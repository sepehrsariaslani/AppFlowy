CREATE SCHEMA IF NOT EXISTS hambaft_workers;
CREATE TABLE IF NOT EXISTS hambaft_workers.definitions (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL, owner_id uuid NOT NULL,
  name text NOT NULL, kind text NOT NULL, shared boolean NOT NULL DEFAULT false,
  current_version integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS worker_definitions_workspace ON hambaft_workers.definitions(workspace_id,owner_id);
CREATE TABLE IF NOT EXISTS hambaft_workers.idempotency (
  workspace_id uuid NOT NULL, owner_id uuid NOT NULL, operation text NOT NULL,
  operation_key uuid NOT NULL, request_hash text NOT NULL, result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,owner_id,operation,operation_key)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.page_drafts (
  workspace_id uuid NOT NULL, owner_id uuid NOT NULL, page_id uuid NOT NULL,
  revision integer NOT NULL DEFAULT 1, data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,owner_id,page_id)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.page_draft_versions (
  workspace_id uuid NOT NULL, owner_id uuid NOT NULL, page_id uuid NOT NULL,
  revision integer NOT NULL, data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,owner_id,page_id,revision),
  FOREIGN KEY(workspace_id,owner_id,page_id)
    REFERENCES hambaft_workers.page_drafts(workspace_id,owner_id,page_id) ON DELETE CASCADE
);
INSERT INTO hambaft_workers.page_draft_versions(workspace_id,owner_id,page_id,revision,data,created_at)
  SELECT workspace_id,owner_id,page_id,revision,data,updated_at FROM hambaft_workers.page_drafts
  ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS hambaft_workers.versions (
  worker_id uuid NOT NULL REFERENCES hambaft_workers.definitions(id) ON DELETE CASCADE,
  version integer NOT NULL, manifest jsonb NOT NULL, files jsonb NOT NULL,
  bundle text NOT NULL, digest text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(worker_id,version)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.projects (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL, owner_id uuid NOT NULL,
  name text NOT NULL, current_version integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS worker_projects_owner ON hambaft_workers.projects(workspace_id,owner_id);
CREATE TABLE IF NOT EXISTS hambaft_workers.project_capabilities (
  project_id uuid NOT NULL REFERENCES hambaft_workers.projects(id) ON DELETE CASCADE,
  key text NOT NULL, worker_id uuid NOT NULL UNIQUE REFERENCES hambaft_workers.definitions(id),
  PRIMARY KEY(project_id,key)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.project_versions (
  project_id uuid NOT NULL REFERENCES hambaft_workers.projects(id) ON DELETE CASCADE,
  version integer NOT NULL, manifest jsonb NOT NULL, files jsonb NOT NULL,
  capabilities jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(project_id,version)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.instances (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL, owner_id uuid NOT NULL,
  worker_id uuid NOT NULL REFERENCES hambaft_workers.definitions(id), version integer NOT NULL,
  target_type text NOT NULL, target_id uuid NOT NULL, bindings jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(worker_id,version) REFERENCES hambaft_workers.versions(worker_id,version)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.instance_grants (
  instance_id uuid NOT NULL REFERENCES hambaft_workers.instances(id) ON DELETE CASCADE,
  user_id uuid NOT NULL, approved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(instance_id,user_id)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.state (
  workspace_id uuid NOT NULL, user_id uuid NOT NULL, worker_id uuid NOT NULL,
  key text NOT NULL, value jsonb NOT NULL, revision bigint NOT NULL DEFAULT 1,
  PRIMARY KEY(workspace_id,user_id,worker_id,key)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.secrets (
  workspace_id uuid NOT NULL, user_id uuid NOT NULL, name text NOT NULL, sealed text NOT NULL,
  PRIMARY KEY(workspace_id,user_id,name)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.secret_scopes (
  workspace_id uuid NOT NULL, owner_id uuid NOT NULL, scope_id uuid NOT NULL,
  PRIMARY KEY(workspace_id,scope_id), UNIQUE(workspace_id,owner_id,scope_id)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.scoped_secrets (
  workspace_id uuid NOT NULL, owner_id uuid NOT NULL, scope_id uuid NOT NULL,
  name text NOT NULL, sealed text NOT NULL,
  PRIMARY KEY(workspace_id,owner_id,scope_id,name),
  FOREIGN KEY(workspace_id,owner_id,scope_id)
    REFERENCES hambaft_workers.secret_scopes(workspace_id,owner_id,scope_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS hambaft_workers.runs (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL, user_id uuid NOT NULL, session_id uuid NOT NULL,
  principal jsonb NOT NULL, worker_id uuid NOT NULL, version integer NOT NULL,
  bindings jsonb NOT NULL, broker_hash text, expires_at timestamptz NOT NULL,
  status text NOT NULL, result jsonb, logs jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS worker_runs_history ON hambaft_workers.runs(workspace_id,user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS hambaft_workers.jobs (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL, user_id uuid NOT NULL,
  principal jsonb NOT NULL, worker_id uuid NOT NULL REFERENCES hambaft_workers.definitions(id),
  version integer NOT NULL, bindings jsonb NOT NULL, input jsonb NOT NULL,
  interval_seconds integer NOT NULL, next_at timestamptz NOT NULL, enabled boolean NOT NULL DEFAULT false,
  lease_until timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS worker_jobs_due ON hambaft_workers.jobs(next_at) WHERE enabled;
ALTER TABLE hambaft_workers.jobs ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'schedule';
ALTER TABLE hambaft_workers.jobs ADD COLUMN IF NOT EXISTS hook_hash text;
ALTER TABLE hambaft_workers.jobs ADD COLUMN IF NOT EXISTS last_error text;
ALTER TABLE hambaft_workers.jobs ADD COLUMN IF NOT EXISTS admin_paused boolean NOT NULL DEFAULT false;
ALTER TABLE hambaft_workers.jobs ADD COLUMN IF NOT EXISTS verification_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE hambaft_workers.jobs ADD COLUMN IF NOT EXISTS verification_failures integer NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS hambaft_workers.oauth_states (
  state_hash text PRIMARY KEY, workspace_id uuid NOT NULL, user_id uuid NOT NULL,
  provider text NOT NULL, principal jsonb NOT NULL, verifier text NOT NULL, browser_hash text NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS hambaft_workers.oauth_tokens (
  workspace_id uuid NOT NULL, user_id uuid NOT NULL, provider text NOT NULL,
  sealed text NOT NULL, PRIMARY KEY(workspace_id,user_id,provider)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.previews (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL, owner_id uuid NOT NULL,
  manifest jsonb NOT NULL, bundle text NOT NULL, target_type text NOT NULL,
  target_id uuid NOT NULL, bindings jsonb NOT NULL, expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS worker_preview_expiry ON hambaft_workers.previews(expires_at);
ALTER TABLE hambaft_workers.runs ADD COLUMN IF NOT EXISTS call_count integer NOT NULL DEFAULT 0;
ALTER TABLE hambaft_workers.runs ADD COLUMN IF NOT EXISTS read_only boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS hambaft_workers.workspace_policy (
  workspace_id uuid PRIMARY KEY, enabled boolean NOT NULL, updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE hambaft_workers.workspace_policy ADD COLUMN IF NOT EXISTS creation_restricted boolean NOT NULL DEFAULT false;
ALTER TABLE hambaft_workers.workspace_policy ADD COLUMN IF NOT EXISTS creation_revision bigint NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS hambaft_workers.creation_grants (
  workspace_id uuid NOT NULL, user_id uuid NOT NULL,
  PRIMARY KEY(workspace_id,user_id)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.sync_state (
  workspace_id uuid NOT NULL, user_id uuid NOT NULL, worker_id uuid NOT NULL,
  binding text NOT NULL, database_id uuid NOT NULL, value jsonb NOT NULL,
  PRIMARY KEY(workspace_id,user_id,worker_id,binding,database_id)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.sync_cycles (
  workspace_id uuid NOT NULL, user_id uuid NOT NULL, worker_id uuid NOT NULL,
  binding text NOT NULL, database_id uuid NOT NULL, value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,user_id,worker_id,binding,database_id)
);
ALTER TABLE hambaft_workers.jobs ADD COLUMN IF NOT EXISTS finished_at timestamptz;
CREATE TABLE IF NOT EXISTS hambaft_workers.managed_databases (
  workspace_id uuid NOT NULL, user_id uuid NOT NULL, worker_id uuid NOT NULL,
  binding text NOT NULL, database_id uuid, view_id uuid, status text NOT NULL,
  PRIMARY KEY(workspace_id,user_id,worker_id,binding)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.pacers (
  workspace_id uuid NOT NULL, worker_id uuid NOT NULL, name text NOT NULL, next_at timestamptz NOT NULL,
  PRIMARY KEY(workspace_id,worker_id,name)
);
ALTER TABLE hambaft_workers.instances ADD COLUMN IF NOT EXISTS placement text;
ALTER TABLE hambaft_workers.instances ADD COLUMN IF NOT EXISTS configuration jsonb NOT NULL DEFAULT '{}';
ALTER TABLE hambaft_workers.instances ADD COLUMN IF NOT EXISTS follow_latest boolean NOT NULL DEFAULT false;
ALTER TABLE hambaft_workers.instance_grants ADD COLUMN IF NOT EXISTS scope_hash text;
ALTER TABLE hambaft_workers.previews ADD COLUMN IF NOT EXISTS placement text;
ALTER TABLE hambaft_workers.previews ADD COLUMN IF NOT EXISTS configuration jsonb NOT NULL DEFAULT '{}';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='hambaft_workers'
    AND table_name='definitions' AND column_name='source_shared') THEN
    ALTER TABLE hambaft_workers.definitions ADD COLUMN source_shared boolean NOT NULL DEFAULT false;
    UPDATE hambaft_workers.definitions SET source_shared=shared;
  END IF;
END $$;
ALTER TABLE hambaft_workers.definitions ADD COLUMN IF NOT EXISTS share_revision bigint NOT NULL DEFAULT 0;
ALTER TABLE hambaft_workers.projects ADD COLUMN IF NOT EXISTS share_revision bigint NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS hambaft_workers.worker_member_grants (
  worker_id uuid NOT NULL REFERENCES hambaft_workers.definitions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL, level text NOT NULL CHECK (level IN ('connect','manage')),
  source_access boolean NOT NULL DEFAULT false, PRIMARY KEY(worker_id,user_id)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.project_member_grants (
  project_id uuid NOT NULL REFERENCES hambaft_workers.projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL, level text NOT NULL CHECK (level IN ('connect','manage')),
  source_access boolean NOT NULL DEFAULT false, PRIMARY KEY(project_id,user_id)
);
ALTER TABLE hambaft_workers.runs ADD COLUMN IF NOT EXISTS member_required boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS hambaft_workers.webhook_limits (
  job_id uuid PRIMARY KEY REFERENCES hambaft_workers.jobs(id) ON DELETE CASCADE,
  window_start timestamptz NOT NULL, count integer NOT NULL
);
CREATE TABLE IF NOT EXISTS hambaft_workers.webhook_deliveries (
  id uuid PRIMARY KEY, job_id uuid NOT NULL REFERENCES hambaft_workers.jobs(id) ON DELETE CASCADE,
  sealed text NOT NULL, retry_safe boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending', attempts integer NOT NULL DEFAULT 0,
  next_at timestamptz NOT NULL DEFAULT now(), lease_until timestamptz,
  run_id uuid, error_code text, created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS worker_webhook_due ON hambaft_workers.webhook_deliveries(next_at)
  WHERE status IN ('pending','running');
ALTER TABLE hambaft_workers.webhook_deliveries ADD COLUMN IF NOT EXISTS lease_token uuid;
ALTER TABLE hambaft_workers.webhook_deliveries ADD COLUMN IF NOT EXISTS dedupe_hash text;
CREATE UNIQUE INDEX IF NOT EXISTS worker_webhook_dedupe ON hambaft_workers.webhook_deliveries(job_id,dedupe_hash)
  WHERE dedupe_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS worker_webhook_history ON hambaft_workers.webhook_deliveries(job_id,created_at DESC);
