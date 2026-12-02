-- Expand-only migration. Existing empty blobs still refer to the legacy key.
-- Do not enable versioned writes during a mixed-binary deployment.
CREATE SEQUENCE af_collab_storage_revision_seq AS bigint;

ALTER TABLE af_collab
  ADD COLUMN snapshot_s3_version uuid,
  ADD COLUMN storage_revision bigint NOT NULL DEFAULT 0,
  ADD CONSTRAINT af_collab_versioned_blob_shape
    CHECK (snapshot_s3_version IS NULL OR octet_length(blob) = 0);

-- Existing rows retain revision zero without a volatile-default backfill.
-- New rows and subsequent writes get unique sequence values, including
-- after a physical delete/recreate of the same oid. Gaps on rollback are OK.
ALTER TABLE af_collab
  ALTER COLUMN storage_revision SET DEFAULT nextval('af_collab_storage_revision_seq');
ALTER SEQUENCE af_collab_storage_revision_seq OWNED BY af_collab.storage_revision;

-- Track content writes and tombstones, not embedding/index-only updates.
CREATE FUNCTION af_collab_bump_storage_revision() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.storage_revision := nextval('af_collab_storage_revision_seq');
  RETURN NEW;
END;
$$;

CREATE TRIGGER af_collab_storage_revision
  BEFORE UPDATE OF blob, len, owner_uid, updated_at, snapshot_s3_version, deleted_at
  ON af_collab FOR EACH ROW EXECUTE FUNCTION af_collab_bump_storage_revision();

-- Legacy SQL never changes the reference. Reject such a write on a
-- versioned row, even if its timestamp/placeholder bytes happen to match.
-- This does not prevent an old binary from reading the legacy S3 key.
CREATE FUNCTION af_collab_guard_versioned_write() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.snapshot_s3_version IS NOT NULL
      AND NEW.snapshot_s3_version IS NOT DISTINCT FROM OLD.snapshot_s3_version THEN
    RAISE EXCEPTION 'versioned collab requires a reference-aware writer';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER af_collab_versioned_write_guard
  BEFORE UPDATE OF blob, len, owner_uid, updated_at, snapshot_s3_version
  ON af_collab FOR EACH ROW EXECUTE FUNCTION af_collab_guard_versioned_write();
