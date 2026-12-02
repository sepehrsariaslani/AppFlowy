-- Independent PostgreSQL snapshot claim. A new claim supersedes an old one.
-- The Redis lease is still a coordination hint, not a transaction fence.
-- No data backfill; only the experimental versioned snapshot path uses this.
CREATE TABLE af_collab_snapshot_claim (
  workspace_id uuid NOT NULL REFERENCES af_workspace(workspace_id) ON DELETE CASCADE,
  object_id uuid NOT NULL,
  token uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (workspace_id, object_id)
);
