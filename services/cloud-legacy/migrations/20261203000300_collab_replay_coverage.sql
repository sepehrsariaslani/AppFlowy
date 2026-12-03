-- Observed replay coverage, not a certificate of pre-generation history.
-- Keeping the revision here (instead of clearing the row on ordinary writes)
-- lets readers detect invalidation by legacy or non-replay writers.
CREATE TABLE af_collab_replay_coverage (
  workspace_id uuid NOT NULL REFERENCES af_workspace(workspace_id) ON DELETE CASCADE,
  object_id uuid NOT NULL REFERENCES af_collab(oid) ON DELETE CASCADE,
  storage_revision bigint NOT NULL,
  generation uuid NOT NULL CHECK (generation <> '00000000-0000-0000-0000-000000000000'::uuid),
  cursor_ms bigint NOT NULL CHECK (cursor_ms >= 0),
  cursor_seq integer NOT NULL CHECK (cursor_seq BETWEEN 0 AND 65535),
  PRIMARY KEY (workspace_id, object_id)
);
