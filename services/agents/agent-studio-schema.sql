CREATE TABLE IF NOT EXISTS hambaft_agents.studio_teams (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL, owner_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1, data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS studio_teams_owner ON hambaft_agents.studio_teams(workspace_id,owner_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS hambaft_agents.studio_team_runs (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL, owner_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('planning','working','summarizing','completed','failed','cancelled','uncertain')),
  data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS studio_team_runs_active ON hambaft_agents.studio_team_runs(status,updated_at)
  WHERE status IN ('planning','working','summarizing');
CREATE INDEX IF NOT EXISTS studio_team_runs_owner ON hambaft_agents.studio_team_runs(workspace_id,owner_id,created_at DESC);
CREATE TABLE IF NOT EXISTS hambaft_agents.studio_browser_profiles (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL, owner_id uuid NOT NULL,
  agent_id uuid NOT NULL REFERENCES hambaft_agents.objects(id) ON DELETE CASCADE,
  site text NOT NULL, origins jsonb NOT NULL, sealed text NOT NULL,
  expires_at timestamptz NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(workspace_id,owner_id,agent_id,site)
);
ALTER TABLE hambaft_agents.studio_browser_profiles ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS hambaft_agents.studio_browser_logins (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL, owner_id uuid NOT NULL,
  agent_id uuid NOT NULL REFERENCES hambaft_agents.objects(id) ON DELETE CASCADE,
  site text NOT NULL, origins jsonb NOT NULL, runner_id text NOT NULL,
  expires_at timestamptz NOT NULL
);
