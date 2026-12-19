-- Apply as the database owner. The runtime role is created separately.
CREATE SCHEMA IF NOT EXISTS hambaft_file_explorer_private;
REVOKE ALL ON SCHEMA hambaft_file_explorer_private FROM PUBLIC;

CREATE OR REPLACE FUNCTION hambaft_file_explorer_private.owner_uid(user_id uuid)
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT uid FROM public.af_user WHERE uuid = $1 AND deleted_at IS NULL
$$;
REVOKE ALL ON FUNCTION hambaft_file_explorer_private.owner_uid(uuid) FROM PUBLIC;

CREATE TABLE IF NOT EXISTS hambaft_file_explorer_private.pending_objects (
  workspace_id uuid NOT NULL,
  owner_uid bigint NOT NULL,
  item_id uuid NOT NULL,
  available_at timestamptz NOT NULL,
  PRIMARY KEY (workspace_id, owner_uid, item_id)
);
CREATE INDEX IF NOT EXISTS explorer_pending_available_idx
  ON hambaft_file_explorer_private.pending_objects (available_at);
CREATE INDEX IF NOT EXISTS hambaft_file_explorer_parent_idx
  ON public.hambaft_file_explorer_item (parent_id) WHERE parent_id IS NOT NULL;

ALTER TABLE public.hambaft_file_explorer_item ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hambaft_explorer_owner ON public.hambaft_file_explorer_item;
CREATE POLICY hambaft_explorer_owner ON public.hambaft_file_explorer_item
  TO hambaft_file_explorer_runtime
  USING (owner_uid = NULLIF(current_setting('hambaft.explorer_uid', true), '')::bigint
    AND workspace_id = NULLIF(current_setting('hambaft.explorer_workspace', true), '')::uuid)
  WITH CHECK (owner_uid = NULLIF(current_setting('hambaft.explorer_uid', true), '')::bigint
    AND workspace_id = NULLIF(current_setting('hambaft.explorer_workspace', true), '')::uuid);

GRANT USAGE ON SCHEMA hambaft_file_explorer_private, hambaft_agents TO hambaft_file_explorer_runtime;
GRANT EXECUTE ON FUNCTION hambaft_file_explorer_private.owner_uid(uuid),
  hambaft_agents.valid_session(uuid, uuid) TO hambaft_file_explorer_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hambaft_file_explorer_item,
  hambaft_file_explorer_private.pending_objects TO hambaft_file_explorer_runtime;
