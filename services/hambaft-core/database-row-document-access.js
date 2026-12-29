import { databaseRowDocumentId } from './database-row-meta.js';

/** Resolve a row document identity, lazily backfilling pre-migration row indexes. */
export async function resolveDatabaseRowDocument(queryable, workspaceId, documentId) {
  const mapped = await queryable.query(
    `SELECT database_id, row_id
       FROM hambaft_core.database_collaboration_rows
      WHERE workspace_id = $1 AND document_id = $2`,
    [workspaceId, documentId]
  );
  if (mapped.rows[0]) return mapped.rows[0];

  const legacyRows = await queryable.query(
    `SELECT database_id, row_id
       FROM hambaft_core.database_collaboration_rows
      WHERE workspace_id = $1 AND document_id IS NULL`,
    [workspaceId]
  );
  const row = legacyRows.rows.find((candidate) => databaseRowDocumentId(candidate.row_id) === documentId.toLowerCase());
  if (!row) return null;

  const backfilled = await queryable.query(
    `UPDATE hambaft_core.database_collaboration_rows
        SET document_id = $4
      WHERE workspace_id = $1 AND database_id = $2 AND row_id = $3 AND document_id IS NULL
      RETURNING database_id, row_id`,
    [workspaceId, row.database_id, row.row_id, documentId]
  );
  return backfilled.rows[0] ?? row;
}
