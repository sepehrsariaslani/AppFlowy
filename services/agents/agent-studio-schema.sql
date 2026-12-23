CREATE TABLE IF NOT EXISTS hambaft_agents.studio_teams (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL, owner_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1, data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS hambaft_agents.studio_workflows (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL, owner_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1, data jsonb NOT NULL, principal jsonb NOT NULL,
  next_run_at timestamptz, schedule_error text, deleted_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE hambaft_agents.studio_workflows ADD COLUMN IF NOT EXISTS hook_hash text;
ALTER TABLE hambaft_agents.studio_workflows ADD COLUMN IF NOT EXISTS hook_window timestamptz;
ALTER TABLE hambaft_agents.studio_workflows ADD COLUMN IF NOT EXISTS hook_count integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS studio_workflows_owner ON hambaft_agents.studio_workflows(workspace_id,owner_id,updated_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS studio_workflows_due ON hambaft_agents.studio_workflows(next_run_at)
  WHERE deleted_at IS NULL AND next_run_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS hambaft_agents.studio_workflow_runs (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL, owner_id uuid NOT NULL,
  workflow_id uuid NOT NULL REFERENCES hambaft_agents.studio_workflows(id),
  status text NOT NULL CHECK (status IN ('running','completed','failed','cancelled','uncertain')),
  data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS studio_workflow_runs_active ON hambaft_agents.studio_workflow_runs(updated_at) WHERE status='running';
CREATE INDEX IF NOT EXISTS studio_workflow_runs_owner ON hambaft_agents.studio_workflow_runs(workspace_id,owner_id,created_at DESC);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='hambaft_agents.runs'::regclass AND tgname='studio_workflow_finished') THEN
    CREATE TRIGGER studio_workflow_finished AFTER UPDATE OF status ON hambaft_agents.runs FOR EACH ROW
      WHEN (NEW.status IN ('completed','failed','cancelled','uncertain') AND NEW.data->'workspaceTask' ? 'workflowRunId')
      EXECUTE FUNCTION hambaft_agents.notify_work('schedule');
  END IF;
END $$;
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
