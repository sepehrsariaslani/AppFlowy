import { createInitialDocumentState } from './document-state.js';

export class AtomicDocumentError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AtomicDocumentError';
    this.code = code;
  }
}

/**
 * Creates a default document and its first Yjs state in the caller's transaction.
 * `client` must already have locked the workspace row and started a transaction.
 */
export async function createAtomicDocument(client, { workspaceId, userId, request }) {
  const { rows: journalInsertRows } = await client.query(
    `INSERT INTO hambaft_core.atomic_creation_requests (workspace_id, request_id, user_id, request_body)
     VALUES ($1, $2, $3, $4::jsonb)
     ON CONFLICT (workspace_id, request_id) DO NOTHING
     RETURNING request_id`,
    [workspaceId, request.request_id, userId, JSON.stringify(request)]
  );
  const { rows: journalRows } = await client.query(
    `SELECT request_body = $3::jsonb AS same_request, receipt
       FROM hambaft_core.atomic_creation_requests
      WHERE workspace_id = $1 AND request_id = $2
      FOR UPDATE`,
    [workspaceId, request.request_id, JSON.stringify(request)]
  );
  const journal = journalRows[0];
  if (!journal?.same_request) {
    throw new AtomicDocumentError('RECORD_ALREADY_EXISTS', 'This request id was used for a different operation.');
  }
  if (!journalInsertRows[0]) {
    if (!journal.receipt) {
      throw new AtomicDocumentError('RECORD_ALREADY_EXISTS', 'The original request is incomplete.');
    }
    return { ...journal.receipt, outcome: 'already_applied' };
  }

  const { rows: siblingRows } = await client.query(
    `SELECT view_id FROM hambaft_core.pages
      WHERE workspace_id = $1 AND parent_view_id = $2 AND deleted_at IS NULL
      ORDER BY position, created_at, view_id
      FOR UPDATE`,
    [workspaceId, request.parent_view_id]
  );
  let insertionIndex = siblingRows.length;
  if (request.position?.kind === 'start') insertionIndex = 0;
  if (request.position?.kind === 'index') insertionIndex = Math.min(request.position.index, siblingRows.length);
  if (request.position?.kind === 'after') {
    const siblingIndex = siblingRows.findIndex((sibling) => sibling.view_id === request.position.view_id);
    if (siblingIndex < 0) {
      throw new AtomicDocumentError('RECORD_ALREADY_EXISTS', 'The requested sibling is no longer available.');
    }
    insertionIndex = siblingIndex + 1;
  }

  const orderedIds = siblingRows.map((sibling) => sibling.view_id);
  orderedIds.splice(insertionIndex, 0, request.view_id);
  for (let index = 0; index < orderedIds.length; index += 1) {
    const viewId = orderedIds[index];
    if (viewId === request.view_id) continue;
    await client.query(
      `UPDATE hambaft_core.pages SET position = $3
        WHERE workspace_id = $1 AND view_id = $2`,
      [workspaceId, viewId, index * 100]
    );
  }

  const inserted = await client.query(
    `INSERT INTO hambaft_core.pages
       (view_id, workspace_id, parent_view_id, layout, name, icon, extra, position, created_by, last_edited_by)
     VALUES ($1, $2, $3, 0, $4, $5::jsonb, $6::jsonb, $7, $8, $8)
     ON CONFLICT (view_id) DO NOTHING
     RETURNING view_id`,
    [
      request.view_id,
      workspaceId,
      request.parent_view_id,
      request.name,
      request.icon == null ? null : JSON.stringify(request.icon),
      JSON.stringify(request.extra ?? {}),
      insertionIndex * 100,
      userId,
    ]
  );
  if (!inserted.rows[0]) {
    throw new AtomicDocumentError('RECORD_ALREADY_EXISTS', 'The requested page identity already exists.');
  }

  await client.query(
    `INSERT INTO hambaft_core.page_documents (workspace_id, view_id, doc_state)
     VALUES ($1, $2, $3)`,
    [workspaceId, request.view_id, createInitialDocumentState(request.view_id)]
  );
  if (request.is_favorite === true) {
    await client.query(
      `INSERT INTO hambaft_core.page_favorites (user_id, workspace_id, view_id)
       VALUES ($1, $2, $3) ON CONFLICT (user_id, view_id) DO NOTHING`,
      [userId, workspaceId, request.view_id]
    );
  }

  const receipt = {
    request_id: request.request_id,
    outcome: 'applied',
    result: { view_id: request.view_id, database_id: null },
  };
  await client.query(
    `UPDATE hambaft_core.atomic_creation_requests SET receipt = $3::jsonb
      WHERE workspace_id = $1 AND request_id = $2`,
    [workspaceId, request.request_id, JSON.stringify(receipt)]
  );
  return receipt;
}
