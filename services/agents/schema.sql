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
