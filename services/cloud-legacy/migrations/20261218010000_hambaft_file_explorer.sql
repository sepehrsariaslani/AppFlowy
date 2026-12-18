CREATE TABLE IF NOT EXISTS public.hambaft_file_explorer_item (
  id UUID PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES public.af_workspace(workspace_id) ON DELETE CASCADE,
  owner_uid BIGINT NOT NULL REFERENCES public.af_user(uid) ON DELETE CASCADE,
  parent_id UUID REFERENCES public.hambaft_file_explorer_item(id) ON DELETE SET NULL,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 255),
  mime_type TEXT,
  size BIGINT NOT NULL DEFAULT 0 CHECK (size >= 0),
  favorite BOOLEAN NOT NULL DEFAULT FALSE,
  tags TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  trashed_at TIMESTAMPTZ,
  trash_root_id UUID,
  CHECK ((trashed_at IS NULL) = (trash_root_id IS NULL)),
  CHECK (mime_type IS NOT NULL OR size = 0)
);

CREATE INDEX IF NOT EXISTS hambaft_file_explorer_owner_idx
  ON public.hambaft_file_explorer_item (workspace_id, owner_uid, id);
