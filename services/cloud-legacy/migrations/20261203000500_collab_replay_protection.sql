-- Protect rows whose committed payload is bound to replay coverage.
-- Existing inconsistent coverage is not repaired or discarded by this migration.
ALTER TABLE af_collab ADD COLUMN replay_protected boolean NOT NULL DEFAULT false;

UPDATE af_collab AS a SET replay_protected = true
FROM af_collab_replay_coverage AS c
WHERE a.oid = c.object_id AND a.workspace_id = c.workspace_id;

CREATE FUNCTION af_collab_keep_replay_protection() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.replay_protected AND NOT NEW.replay_protected THEN
    RAISE EXCEPTION 'Cannot remove replay protection outside recovery';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER af_collab_keep_replay_protection
BEFORE UPDATE OF replay_protected ON af_collab
FOR EACH ROW EXECUTE FUNCTION af_collab_keep_replay_protection();

-- Ordinary writes that bypass the updated application SQL still cannot
-- commit a protected live row with a stale/missing coverage revision.
-- The replay writer records the new coverage in the same transaction.
-- Query the current row, not the queued trigger's intermediate NEW tuple.
CREATE FUNCTION af_collab_validate_replay_commit() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM af_collab AS a
    WHERE a.oid = NEW.oid AND a.replay_protected AND a.deleted_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM af_collab_replay_coverage AS c
        WHERE c.object_id = a.oid AND c.workspace_id = a.workspace_id
          AND c.storage_revision = a.storage_revision
      )
  ) THEN
    RAISE EXCEPTION 'Protected collab requires matching committed replay coverage';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER af_collab_replay_commit_guard
AFTER INSERT OR UPDATE ON af_collab
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW WHEN (NEW.replay_protected)
EXECUTE FUNCTION af_collab_validate_replay_commit();
