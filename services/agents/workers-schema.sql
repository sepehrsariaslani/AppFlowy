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
CREATE TABLE IF NOT EXISTS hambaft_workers.component_draft_versions (
  workspace_id uuid NOT NULL, owner_id uuid NOT NULL, page_id uuid NOT NULL, target_key text NOT NULL,
  revision integer NOT NULL, data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,owner_id,page_id,target_key,revision)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.mcp_component_drafts (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL, owner_id uuid NOT NULL,
  database_id uuid, revision integer NOT NULL CHECK (revision > 0), data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS worker_mcp_component_drafts_owner
  ON hambaft_workers.mcp_component_drafts(workspace_id,owner_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS hambaft_workers.print_templates (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,128}$'),
  workspace_id uuid NOT NULL, owner_id uuid NOT NULL, database_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0), data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS worker_print_templates_owner_database
  ON hambaft_workers.print_templates(workspace_id,owner_id,database_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS hambaft_workers.mcp_component_draft_versions (
  draft_id uuid NOT NULL, workspace_id uuid NOT NULL, owner_id uuid NOT NULL,
  revision integer NOT NULL, data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(draft_id,workspace_id,owner_id,revision)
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
ALTER TABLE hambaft_workers.project_capabilities ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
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
ALTER TABLE hambaft_workers.oauth_states ADD COLUMN IF NOT EXISTS worker_id uuid;
ALTER TABLE hambaft_workers.oauth_states ADD COLUMN IF NOT EXISTS scope_id uuid;
ALTER TABLE hambaft_workers.oauth_states ADD COLUMN IF NOT EXISTS config_hash text;
CREATE TABLE IF NOT EXISTS hambaft_workers.oauth_scoped_tokens (
  workspace_id uuid NOT NULL, user_id uuid NOT NULL, scope_id uuid NOT NULL,
  provider text NOT NULL, config_hash text NOT NULL, sealed text NOT NULL,
  PRIMARY KEY(workspace_id,user_id,scope_id,provider)
);
CREATE TABLE IF NOT EXISTS hambaft_workers.oauth_scopes (
  workspace_id uuid NOT NULL, scope_id uuid NOT NULL, revision bigint NOT NULL,
  PRIMARY KEY(workspace_id,scope_id)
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
CREATE TABLE IF NOT EXISTS hambaft_workers.sync_links (
  workspace_id uuid NOT NULL, user_id uuid NOT NULL, worker_id uuid NOT NULL,
  binding text NOT NULL, database_id uuid NOT NULL, namespace_id uuid NOT NULL,
  PRIMARY KEY(workspace_id,user_id,worker_id,binding,database_id)
);
CREATE INDEX IF NOT EXISTS sync_links_database ON hambaft_workers.sync_links(workspace_id,database_id);
CREATE INDEX IF NOT EXISTS sync_state_database ON hambaft_workers.sync_state(workspace_id,database_id);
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
ALTER TABLE hambaft_workers.managed_databases ADD COLUMN IF NOT EXISTS declaration jsonb;
ALTER TABLE hambaft_workers.managed_databases ADD COLUMN IF NOT EXISTS properties jsonb;
ALTER TABLE hambaft_workers.managed_databases ADD COLUMN IF NOT EXISTS operation jsonb;
ALTER TABLE hambaft_workers.managed_databases ADD COLUMN IF NOT EXISTS controlled boolean NOT NULL DEFAULT false;
ALTER TABLE hambaft_workers.managed_databases ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS worker_managed_database_owner ON hambaft_workers.managed_databases(workspace_id,database_id);
CREATE TABLE IF NOT EXISTS hambaft_workers.managed_field_backups (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL, user_id uuid NOT NULL, worker_id uuid NOT NULL,
  binding text NOT NULL, database_id uuid NOT NULL, field_id text NOT NULL, property text NOT NULL,
  field_type text NOT NULL, snapshot text NOT NULL, status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS worker_managed_field_backups_owner
  ON hambaft_workers.managed_field_backups(workspace_id,user_id,worker_id,binding,created_at DESC);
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
ALTER TABLE hambaft_workers.previews ADD COLUMN IF NOT EXISTS source_draft_id uuid;
ALTER TABLE hambaft_workers.previews ADD COLUMN IF NOT EXISTS source_draft_revision integer;
ALTER TABLE hambaft_workers.previews ADD COLUMN IF NOT EXISTS package_digest text;
ALTER TABLE hambaft_workers.previews ADD COLUMN IF NOT EXISTS bindings_digest text;
ALTER TABLE hambaft_workers.previews ADD COLUMN IF NOT EXISTS configuration_digest text;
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
CREATE TABLE IF NOT EXISTS hambaft_workers.worker_secret_access (
  worker_id uuid NOT NULL, version integer NOT NULL, user_id uuid NOT NULL,
  share_revision bigint NOT NULL, granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(worker_id,version,user_id),
  FOREIGN KEY(worker_id,version) REFERENCES hambaft_workers.versions(worker_id,version) ON DELETE CASCADE
);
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

-- Rolling workspace budgets. Reservations are serialized in the database across
-- agent instances. One-second buckets conservatively include the boundary second.
CREATE TABLE IF NOT EXISTS hambaft_workers.budget_seconds (
  workspace_id uuid NOT NULL, kind text NOT NULL, scope text NOT NULL DEFAULT '',
  slot_second bigint NOT NULL, units integer NOT NULL CHECK (units>0),
  PRIMARY KEY(workspace_id,kind,scope,slot_second)
);
CREATE INDEX IF NOT EXISTS worker_budget_cleanup ON hambaft_workers.budget_seconds(slot_second);

CREATE OR REPLACE FUNCTION hambaft_workers.reserve_budget(workspace uuid, charges jsonb)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  charge jsonb;
  win jsonb;
  stamp bigint;
  seconds integer;
  ceiling bigint;
  requested integer;
  used bigint;
  expires bigint;
  delay integer := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('worker-budget:' || workspace::text,0));
  stamp := floor(extract(epoch FROM clock_timestamp()))::bigint;
  FOR charge IN SELECT value FROM jsonb_array_elements(charges) LOOP
    requested := (charge->>'units')::integer;
    IF requested IS NULL OR requested<1 THEN RAISE EXCEPTION 'invalid budget charge'; END IF;
    FOR win IN SELECT value FROM jsonb_array_elements(charge->'windows') LOOP
      seconds := (win->>0)::integer;
      ceiling := (win->>1)::bigint;
      IF seconds<1 OR seconds>86400 OR ceiling<requested THEN RAISE EXCEPTION 'invalid budget window'; END IF;
      SELECT coalesce(sum(b.units),0) INTO used FROM hambaft_workers.budget_seconds b
        WHERE b.workspace_id=workspace AND b.kind=charge->>'kind' AND b.scope=charge->>'scope'
          AND b.slot_second>=stamp-seconds;
      IF used+requested>ceiling THEN
        SELECT min(q.slot_second) INTO expires FROM (
          SELECT b.slot_second,sum(b.units) OVER (ORDER BY b.slot_second) AS released
          FROM hambaft_workers.budget_seconds b
          WHERE b.workspace_id=workspace AND b.kind=charge->>'kind' AND b.scope=charge->>'scope'
            AND b.slot_second>=stamp-seconds
        ) q WHERE q.released>=used+requested-ceiling;
        delay := greatest(delay,(expires+seconds+1-stamp)::integer);
      END IF;
    END LOOP;
  END LOOP;
  IF delay>0 THEN RETURN delay; END IF;
  FOR charge IN SELECT value FROM jsonb_array_elements(charges) LOOP
    INSERT INTO hambaft_workers.budget_seconds(workspace_id,kind,scope,slot_second,units)
      VALUES(workspace,charge->>'kind',charge->>'scope',stamp,(charge->>'units')::integer)
      ON CONFLICT(workspace_id,kind,scope,slot_second) DO UPDATE
        SET units=hambaft_workers.budget_seconds.units+EXCLUDED.units;
  END LOOP;
  RETURN 0;
END;
$$;

CREATE TABLE IF NOT EXISTS hambaft_workers.project_publish_credentials (
  id uuid PRIMARY KEY, workspace_id uuid NOT NULL,
  project_id uuid NOT NULL REFERENCES hambaft_workers.projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL, session_id uuid NOT NULL, role text NOT NULL, audience text NOT NULL,
  name text NOT NULL, token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS worker_publish_credentials_project
  ON hambaft_workers.project_publish_credentials(workspace_id,project_id,created_at DESC);
CREATE TABLE IF NOT EXISTS hambaft_workers.project_publish_events (
  workspace_id uuid NOT NULL, project_id uuid NOT NULL,
  credential_id uuid REFERENCES hambaft_workers.project_publish_credentials(id),
  actor_id uuid NOT NULL, channel text NOT NULL CHECK (channel IN ('session','ci')),
  version integer NOT NULL, digest text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(project_id,version),
  FOREIGN KEY(project_id,version) REFERENCES hambaft_workers.project_versions(project_id,version) ON DELETE CASCADE
);
-- Older events did not record whether a publication was a restore.
ALTER TABLE hambaft_workers.project_publish_events ADD COLUMN IF NOT EXISTS action text;
ALTER TABLE hambaft_workers.project_publish_events ADD COLUMN IF NOT EXISTS restored_from_version integer;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='hambaft_workers.project_publish_events'::regclass
    AND conname='project_publish_event_action') THEN
    ALTER TABLE hambaft_workers.project_publish_events ADD CONSTRAINT project_publish_event_action CHECK (
      CASE WHEN action IS NULL OR action='publish' THEN restored_from_version IS NULL
        WHEN action='restore' THEN restored_from_version IS NOT NULL AND restored_from_version>0
          AND restored_from_version<version
        ELSE false END
    ) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='hambaft_workers.project_publish_events'::regclass
    AND conname='project_publish_event_restore_source') THEN
    ALTER TABLE hambaft_workers.project_publish_events ADD CONSTRAINT project_publish_event_restore_source
      FOREIGN KEY(project_id,restored_from_version)
      REFERENCES hambaft_workers.project_versions(project_id,version) NOT VALID;
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS hambaft_workers.worker_publication_events (
  id bigserial PRIMARY KEY, workspace_id uuid NOT NULL, worker_id uuid NOT NULL,
  actor_id uuid NOT NULL, action text NOT NULL CHECK (action IN ('publish','restore')),
  version integer NOT NULL, previous_version integer, digest text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(worker_id,version) REFERENCES hambaft_workers.versions(worker_id,version) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS worker_publication_events_worker
  ON hambaft_workers.worker_publication_events(workspace_id,worker_id,id DESC);
