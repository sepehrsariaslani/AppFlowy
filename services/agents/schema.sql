CREATE SCHEMA IF NOT EXISTS hambaft_agents;
CREATE TABLE IF NOT EXISTS hambaft_agents.objects (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('agent','skill','chat','connection','trigger','settings')),
  version integer NOT NULL DEFAULT 1,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agent_objects_owner ON hambaft_agents.objects(workspace_id,owner_id,kind,updated_at DESC);
CREATE TABLE IF NOT EXISTS hambaft_agents.runs (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  chat_id uuid NOT NULL,
  agent_id uuid,
  status text NOT NULL CHECK (status IN ('queued','running','approval','completed','failed','cancelled','uncertain')),
  data jsonb NOT NULL,
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS agent_one_active_chat ON hambaft_agents.runs(chat_id)
  WHERE status IN ('queued','running','approval');
ALTER TABLE hambaft_agents.runs ADD COLUMN IF NOT EXISTS steering_version bigint NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS agent_run_queue ON hambaft_agents.runs(status,created_at);
CREATE INDEX IF NOT EXISTS agent_run_chat ON hambaft_agents.runs(workspace_id,owner_id,chat_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS agent_run_owner_recent ON hambaft_agents.runs(workspace_id,owner_id,created_at DESC,id DESC);
CREATE TABLE IF NOT EXISTS hambaft_agents.events (
  seq bigserial PRIMARY KEY,
  run_id uuid NOT NULL REFERENCES hambaft_agents.runs(id) ON DELETE CASCADE,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agent_event_cursor ON hambaft_agents.events(run_id,seq);
CREATE TABLE IF NOT EXISTS hambaft_agents.oauth (
  state_hash text PRIMARY KEY,
  data jsonb NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS hambaft_agents.firings (
  trigger_id uuid NOT NULL,
  occurrence text NOT NULL,
  PRIMARY KEY(trigger_id,occurrence)
);
CREATE TABLE IF NOT EXISTS hambaft_agents.usage_days (
  workspace_id uuid NOT NULL, owner_id uuid NOT NULL, day date NOT NULL,
  requests integer NOT NULL DEFAULT 0, tokens bigint NOT NULL DEFAULT 0,
  PRIMARY KEY(workspace_id,owner_id,day)
);
CREATE TABLE IF NOT EXISTS hambaft_agents.schedules (
  trigger_id uuid PRIMARY KEY REFERENCES hambaft_agents.objects(id) ON DELETE CASCADE,
  principal jsonb NOT NULL, next_at timestamptz NOT NULL DEFAULT now(),
  fingerprint text, enabled boolean NOT NULL DEFAULT false, error text
);
CREATE INDEX IF NOT EXISTS agent_schedule_due ON hambaft_agents.schedules(next_at) WHERE enabled;
CREATE INDEX IF NOT EXISTS agent_running_lease ON hambaft_agents.runs(lease_until)
  WHERE status='running' AND lease_until IS NOT NULL;

-- PostgreSQL delivers notifications only after the transaction commits.
-- Empty payloads never contain workspace or user data.
CREATE OR REPLACE FUNCTION hambaft_agents.notify_work()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  PERFORM pg_notify('hambaft_agents_work', TG_ARGV[0]);
  RETURN NEW;
END
$$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='hambaft_agents.runs'::regclass AND tgname='agent_runs_wake') THEN
    CREATE TRIGGER agent_runs_wake AFTER INSERT OR UPDATE OF status ON hambaft_agents.runs
      FOR EACH ROW WHEN (NEW.status='queued') EXECUTE FUNCTION hambaft_agents.notify_work('queue');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='hambaft_agents.schedules'::regclass AND tgname='agent_schedules_wake') THEN
    CREATE TRIGGER agent_schedules_wake AFTER INSERT OR UPDATE OF enabled,next_at ON hambaft_agents.schedules
      FOR EACH ROW WHEN (NEW.enabled) EXECUTE FUNCTION hambaft_agents.notify_work('schedule');
  END IF;
END
$$;
CREATE UNIQUE INDEX IF NOT EXISTS agent_one_settings ON hambaft_agents.objects(workspace_id,owner_id) WHERE kind='settings';

-- GoTrue enables RLS on its tables. The migration owner must be able to
-- read them through RLS. Expose only this bounded session check to the
-- runtime role, and grant EXECUTE to that role separately.
CREATE OR REPLACE FUNCTION hambaft_agents.valid_session(session_id uuid, user_id uuid)
RETURNS TABLE(email text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT u.email::text
  FROM auth.sessions s
  JOIN auth.users u ON u.id = s.user_id
  WHERE s.id = $1 AND s.user_id = $2
    AND (s.not_after IS NULL OR s.not_after > now())
    AND s.created_at > now() - interval '30 days'
    AND u.deleted_at IS NULL
    AND (u.banned_until IS NULL OR u.banned_until <= now())
    AND NOT u.is_anonymous
$$;
REVOKE ALL ON FUNCTION hambaft_agents.valid_session(uuid, uuid) FROM PUBLIC;

CREATE TABLE IF NOT EXISTS hambaft_agents.chatgpt_active (
  workspace_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  connection_id uuid NOT NULL REFERENCES hambaft_agents.objects(id) ON DELETE CASCADE,
  PRIMARY KEY(workspace_id,owner_id)
);
CREATE TABLE IF NOT EXISTS hambaft_agents.chatgpt_vm_owner (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  owner_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hambaft_agents.message_conversations (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('direct','group')),
  name text,
  direct_key text,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind='direct' AND direct_key IS NOT NULL AND name IS NULL) OR
         (kind='group' AND direct_key IS NULL AND name IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS message_direct_conversation
  ON hambaft_agents.message_conversations(workspace_id,direct_key) WHERE kind='direct';
CREATE INDEX IF NOT EXISTS message_conversation_workspace
  ON hambaft_agents.message_conversations(workspace_id,updated_at DESC);

CREATE TABLE IF NOT EXISTS hambaft_agents.message_participants (
  conversation_id uuid NOT NULL REFERENCES hambaft_agents.message_conversations(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('owner','member')),
  display_name text NOT NULL DEFAULT '',
  avatar_url text,
  joined_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz NOT NULL DEFAULT now(),
  typing_until timestamptz,
  PRIMARY KEY(conversation_id,user_id)
);
CREATE INDEX IF NOT EXISTS message_participant_inbox
  ON hambaft_agents.message_participants(workspace_id,user_id,conversation_id);

CREATE TABLE IF NOT EXISTS hambaft_agents.messages (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  conversation_id uuid NOT NULL REFERENCES hambaft_agents.message_conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL,
  parent_message_id uuid REFERENCES hambaft_agents.messages(id) ON DELETE SET NULL,
  content text NOT NULL CHECK (length(content) <= 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS message_history
  ON hambaft_agents.messages(workspace_id,conversation_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS message_threads
  ON hambaft_agents.messages(conversation_id,parent_message_id,created_at,id);
-- message_sender_latest is created concurrently by migrate.js for existing installations.

CREATE TABLE IF NOT EXISTS hambaft_agents.message_reactions (
  message_id uuid NOT NULL REFERENCES hambaft_agents.messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  emoji text NOT NULL CHECK (length(emoji) <= 16),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(message_id,user_id,emoji)
);

CREATE TABLE IF NOT EXISTS hambaft_agents.message_attachments (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  conversation_id uuid NOT NULL REFERENCES hambaft_agents.message_conversations(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL,
  message_id uuid REFERENCES hambaft_agents.messages(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) <= 128),
  mime_type text NOT NULL,
  size integer NOT NULL CHECK (size > 0 AND size <= 5242880),
  content bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS message_attachment_message
  ON hambaft_agents.message_attachments(workspace_id,conversation_id,message_id);
CREATE INDEX IF NOT EXISTS message_attachment_orphans
  ON hambaft_agents.message_attachments(created_at) WHERE message_id IS NULL;

-- Personal Search Console connections and their workspace database syncs.
CREATE TABLE IF NOT EXISTS hambaft_agents.search_console_jobs (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  connection_id uuid NOT NULL,
  principal jsonb NOT NULL,
  config jsonb NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  requested boolean NOT NULL DEFAULT false,
  next_at timestamptz,
  paused_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS search_console_due ON hambaft_agents.search_console_jobs(next_at)
  WHERE enabled OR requested;
CREATE INDEX IF NOT EXISTS search_console_owner ON hambaft_agents.search_console_jobs(workspace_id,owner_id);
CREATE TABLE IF NOT EXISTS hambaft_agents.search_console_runs (
  id uuid PRIMARY KEY,
  job_id uuid NOT NULL REFERENCES hambaft_agents.search_console_jobs(id) ON DELETE CASCADE,
  status text NOT NULL,
  error text,
  counts jsonb NOT NULL DEFAULT '{}',
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS search_console_run_history ON hambaft_agents.search_console_runs(job_id,started_at DESC);
CREATE TABLE IF NOT EXISTS hambaft_agents.search_console_rows (
  job_id uuid NOT NULL REFERENCES hambaft_agents.search_console_jobs(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('query','page','pair')),
  source_key text NOT NULL,
  row_id uuid,
  revision text,
  value_hash text,
  pending_fields text[],
  PRIMARY KEY(job_id,kind,source_key)
);
ALTER TABLE hambaft_agents.search_console_rows ADD COLUMN IF NOT EXISTS pending_fields text[];
CREATE TABLE IF NOT EXISTS hambaft_agents.chat_folders (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS chat_folder_name
  ON hambaft_agents.chat_folders(workspace_id,owner_id,lower(name));
CREATE TABLE IF NOT EXISTS hambaft_agents.chat_folder_members (
  chat_id uuid PRIMARY KEY REFERENCES hambaft_agents.objects(id) ON DELETE CASCADE,
  folder_id uuid NOT NULL REFERENCES hambaft_agents.chat_folders(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS chat_folder_members_folder ON hambaft_agents.chat_folder_members(folder_id);

CREATE TABLE IF NOT EXISTS hambaft_agents.agent_memories (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  agent_id uuid NOT NULL REFERENCES hambaft_agents.objects(id) ON DELETE CASCADE,
  source_run_id uuid NOT NULL REFERENCES hambaft_agents.runs(id) ON DELETE CASCADE,
  text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 2000),
  slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 20),
  version integer NOT NULL DEFAULT 1,
  UNIQUE(agent_id,slot),
  UNIQUE(agent_id,source_run_id)
);

-- Personal views of the skill library, scoped to the current workspace and owner.
CREATE TABLE IF NOT EXISTS hambaft_agents.skill_views (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  config jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS skill_view_name
  ON hambaft_agents.skill_views(workspace_id,owner_id,lower(name));

-- The skill library uses a private native database for its views and properties.
CREATE TABLE IF NOT EXISTS hambaft_agents.native_skill_libraries (
  workspace_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  space_id uuid NOT NULL,
  database_id uuid,
  view_id uuid,
  fields jsonb,
  state jsonb NOT NULL DEFAULT '{"stage":"space"}'::jsonb,
  PRIMARY KEY(workspace_id,owner_id)
);
CREATE TABLE IF NOT EXISTS hambaft_agents.native_skill_rows (
  workspace_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  skill_id uuid NOT NULL,
  row_id uuid NOT NULL,
  PRIMARY KEY(workspace_id,owner_id,skill_id),
  UNIQUE(workspace_id,owner_id,row_id)
);

-- The editable database index belongs to one workspace member.
CREATE TABLE IF NOT EXISTS hambaft_agents.native_database_libraries (
  workspace_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  space_id uuid NOT NULL,
  database_id uuid,
  view_id uuid,
  fields jsonb,
  state jsonb NOT NULL,
  PRIMARY KEY(workspace_id,owner_id)
);
CREATE TABLE IF NOT EXISTS hambaft_agents.native_database_library_entries (
  workspace_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  database_id uuid NOT NULL,
  row_id uuid,
  PRIMARY KEY(workspace_id,owner_id,database_id),
  FOREIGN KEY(workspace_id,owner_id)
    REFERENCES hambaft_agents.native_database_libraries(workspace_id,owner_id)
);
SET lock_timeout = '2s';
ALTER TABLE hambaft_agents.native_database_library_entries ADD COLUMN IF NOT EXISTS row_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS native_database_library_entries_row_idx
  ON hambaft_agents.native_database_library_entries(workspace_id,owner_id,row_id) WHERE row_id IS NOT NULL;
RESET lock_timeout;
