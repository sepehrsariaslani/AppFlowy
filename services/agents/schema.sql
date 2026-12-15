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
CREATE INDEX IF NOT EXISTS agent_run_queue ON hambaft_agents.runs(status,created_at);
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
