import { databaseAccess } from '../local-mcp/workspace-tools.js';
import { describeNativeFields, readNativeDatabase } from '../local-mcp/native-database.js';
import { readNativeRow } from '../local-mcp/native-row.js';
import { Problem, requireId, uuid } from './security.js';

export function readButtonPersonIds(row, fieldId) {
  const cell = row.get('cells')?.get(fieldId);
  if (!cell) return [];
  if (typeof cell.get !== 'function' || typeof cell.has !== 'function' || Number(cell.get('field_type')) !== 15 ||
      cell.has('source_field_type') && Number(cell.get('source_field_type')) !== 15 || cell.has('rich_text'))
    throw new Problem(409, 'changed');
  let ids;
  try { ids = JSON.parse(cell.get('data') || '[]'); } catch { throw new Problem(409, 'changed'); }
  if (!Array.isArray(ids) || ids.length > 20 || ids.some(id => !uuid(id)) || new Set(ids).size !== ids.length)
    throw new Problem(400, 'invalid_arguments');
  return ids;
}

export async function buttonPersonRecipients(args, principal, auth) {
  const databaseId = requireId(args.database_id), rowId = requireId(args.row_id), fieldId = args.person_field_id;
  if (typeof fieldId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(fieldId)) throw new Problem(400, 'invalid_arguments');
  const token = await auth.workspace(principal), cloud = auth.cloud;
  const context = { cloud, token, workspaceId: principal.workspace, databaseId };
  await databaseAccess(cloud, token, '/api/workspace/' + principal.workspace, databaseId);
  const database = await readNativeDatabase(context);
  try {
    if (!describeNativeFields(database).some(field => field.id === fieldId && field.type === 15))
      throw new Problem(400, 'invalid_arguments');
  } finally { database.doc.destroy(); }
  const row = await readNativeRow({ ...context, rowId, includeRevision: false });
  try { return readButtonPersonIds(row.row, fieldId); } finally { row.doc.destroy(); }
}
