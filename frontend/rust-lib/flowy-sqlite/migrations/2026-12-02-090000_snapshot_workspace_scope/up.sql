-- Legacy snapshots remain stored with NULL provenance. New readers only expose
-- rows explicitly associated with the active workspace.
ALTER TABLE collab_snapshot
    ADD COLUMN workspace_id TEXT DEFAULT NULL;
