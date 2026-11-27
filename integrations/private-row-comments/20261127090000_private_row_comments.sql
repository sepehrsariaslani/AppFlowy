-- Private, authenticated workspace comments; independent of public publishing.
CREATE TABLE IF NOT EXISTS af_private_row_comment (
  workspace_id UUID NOT NULL REFERENCES af_workspace(workspace_id) ON DELETE CASCADE,
  database_id UUID NOT NULL,
  row_id UUID NOT NULL,
  id UUID NOT NULL,
  reply_to UUID,
  thread_id UUID NOT NULL,
  resolved BOOLEAN NOT NULL DEFAULT false,
  author_uid BIGINT REFERENCES af_user(uid) ON DELETE SET NULL,
  author_name TEXT NOT NULL CHECK (char_length(author_name) <= 200),
  body TEXT NOT NULL CHECK (char_length(body) <= 4000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (workspace_id, database_id, row_id, id),
  FOREIGN KEY (workspace_id, database_id, row_id, reply_to)
    REFERENCES af_private_row_comment(workspace_id, database_id, row_id, id),
  FOREIGN KEY (workspace_id, database_id, row_id, thread_id)
    REFERENCES af_private_row_comment(workspace_id, database_id, row_id, id),
  CHECK (reply_to IS NULL OR reply_to <> id),
  CHECK ((reply_to IS NULL AND thread_id = id) OR (reply_to IS NOT NULL AND thread_id <> id)),
  CHECK (NOT resolved OR thread_id = id),
  CHECK ((deleted AND body = '') OR (NOT deleted AND char_length(btrim(body)) > 0))
);
CREATE INDEX IF NOT EXISTS idx_private_row_comment_page
  ON af_private_row_comment(workspace_id, database_id, row_id, created_at DESC, id DESC);
