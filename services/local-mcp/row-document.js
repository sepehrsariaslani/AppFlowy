import { createHash } from 'node:crypto';
import * as Y from 'yjs';
import { readNativeRow } from './native-row.js';
import { readNativeDatabase } from './native-database.js';
import { readNativeDocument, readNativeDocumentBlocks } from './native-document.js';
import { requireRevision } from './native-revision.js';
import { ToolError } from './tool-query.js';

// The editor derives the document UUID with UUIDv5('document_id', rowId).
export function rowDocumentId(rowId) {
  const bytes = createHash('sha1').update(Buffer.from(rowId.replaceAll('-', ''), 'hex')).update('document_id').digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 80; bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function rowCreationRequestId(workspaceId, key) {
  const bytes = createHash('sha256').update(JSON.stringify([workspaceId, key])).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

// Verify the source database and row before checking or opening the document.
export async function resolveRowDocument(context, databaseId, rowId, authorizeDatabase, listDatabases, write = false) {
  const { cloud, token, workspaceId } = context;
  const base = '/api/workspace/' + workspaceId;
  await authorizeDatabase(cloud, token, base, databaseId, write);
  const db = (await listDatabases(cloud, token, base)).find((item) => item.id === databaseId);
  const permission = await cloud(`${base}/collab/${databaseId}/permission?collab_type=1`, token);
  const viewId = permission.governing_view_id;
  if (!db || !Array.isArray(db.views) || !db.views.some((view) => view.view_id === viewId)) {
    throw new ToolError('VERSION_CONFLICT', 'نمای مبدأ پایگاه داده تأیید نشد.');
  }
  const nativeDb = await readNativeDatabase({ cloud, token, workspaceId, databaseId, includeRevision: false });
  try {
    const orders = nativeDb.database.get('views').get(viewId)?.get?.('row_orders');
    if (!(orders instanceof Y.Array) || !orders.toArray().some((entry) => entry?.id === rowId && !entry.is_deleted)) {
      throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف در نمای فعال پایگاه پیدا نشد.');
    }
  } finally { nativeDb.doc.destroy(); }
  const row = await readNativeRow({ cloud, token, workspaceId, databaseId, rowId, write });
  const rowRevision = row.revision; row.doc.destroy();
  const documentId = rowDocumentId(rowId);
  // The web editor checks the derived document object. Older Cloud versions
  // expose a row-specific endpoint that derives the same ID server-side.
  let existence;
  try { existence = await cloud(`${base}/collab/${documentId}/collab-exists`, token); }
  catch (error) {
    if (error.upstreamStatus !== 404) throw error;
    existence = await cloud(`${base}/collab/${rowId}/row-document-collab-exists`, token);
  }
  if (typeof existence?.exists !== 'boolean') throw new ToolError('UPSTREAM_ERROR', 'وضعیت سند ردیف مشخص نشد.', true);
  return { documentId, rowRevision, exists: existence.exists, viewId, databaseCanWrite: permission.can_write === true,
    native: { cloud, token, workspaceId, pageId: documentId, rowSource: { databaseId, rowId } } };
}

// The editor uses this row-meta flag to show that the row has content.
// Only change it after the document write has succeeded and been read back.
export async function markRowDocumentNonempty(context, databaseId, rowId) {
  return markRowDocumentState(context,databaseId,rowId,false);
}

export async function markRowDocumentState(context, databaseId, rowId, empty) {
  if (typeof empty!=='boolean') throw new ToolError('VALIDATION_ERROR','وضعیت سند ردیف معتبر نیست.');
  const { cloud, token, workspaceId } = context;
  const key = createHash('sha1').update(Buffer.from(rowId.replaceAll('-', ''), 'hex')).update('is_document_empty').digest();
  key[6] = (key[6] & 15) | 80; key[8] = (key[8] & 63) | 128;
  const hex = key.subarray(0, 16).toString('hex');
  const metaId = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  const native = { cloud, token, workspaceId, databaseId, rowId, write: true };
  const row = await readNativeRow(native);
  try {
    let meta = row.doc.getMap('data').get('meta');
    if (meta instanceof Y.Map && meta.get(metaId) === empty) return;
    if (meta !== undefined && !(meta instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'فراداده ردیف معتبر نیست.');
    const vector = Y.encodeStateVector(row.doc);
    row.doc.transact(() => {
      if (!meta) { meta = new Y.Map(); row.doc.getMap('data').set('meta', meta); }
      meta.set(metaId, empty);
    }, 'hambaft-mcp');
    const current = await readNativeRow(native);
    try { requireRevision(current.revision, row.revision, 'ردیف هنگام ثبت سند تغییر کرده است.'); }
    finally { current.doc.destroy(); }
    await cloud(`/api/workspace/v1/${workspaceId}/collab/${rowId}/web-update`, token, {
      method: 'POST', body: { collab_type: 4, doc_state: Array.from(Y.encodeStateAsUpdate(row.doc, vector)) },
    });
  } finally { row.doc.destroy(); }
}

export async function rowDocumentStatus(context, databaseId, rowId, authorizeDatabase, listDatabases) {
  const result = { row_id: rowId, database_id: databaseId, document_id: rowDocumentId(rowId),
    has_doc: null, document_revision: null, row_revision: null, document_status: 'unavailable',
    permissions: { can_read: null, can_write: null } };
  try {
    const info = await resolveRowDocument(context, databaseId, rowId, authorizeDatabase, listDatabases);
    result.row_revision = info.rowRevision; result.has_doc = info.exists;
    const rowPermission = await context.cloud(`/api/workspace/${context.workspaceId}/collab/${rowId}/permission?collab_type=4`, context.token);
    result.permissions = { can_read: rowPermission?.can_read === true, can_write: info.databaseCanWrite && rowPermission?.can_write === true };
    if (!info.exists) { result.document_status = 'missing'; return result; }
    const permission = await context.cloud(`/api/workspace/${context.workspaceId}/collab/${info.documentId}/permission?collab_type=0`, context.token);
    if (permission?.object_id !== info.documentId || permission.collab_type !== 0 || permission.can_read !== true) {
      result.document_status = 'permission_denied'; return result;
    }
    result.permissions = { can_read: true, can_write: result.permissions.can_write && permission.can_write === true };
    const doc = await readNativeDocument(info.native);
    try { result.document_revision = doc.revision; result.document_status = 'available'; }
    finally { doc.doc.destroy(); }
  } catch (error) {
    result.document_status = error.code === 'PERMISSION_DENIED' || error.status === 403 || error.diagnostics?.cloud_code === 1012
      ? 'permission_denied' : 'unavailable';
    result.error_code = error.code ?? (result.document_status === 'permission_denied' ? 'PERMISSION_DENIED' : 'UPSTREAM_ERROR');
    if (error.diagnostics) result.diagnostics = error.diagnostics;
  }
  return result;
}

export async function ensureRowDocument(context, args, authorizeDatabase, listDatabases) {
  const info = await resolveRowDocument(context, args.database_id, args.row_id, authorizeDatabase, listDatabases, true);
  requireRevision(info.rowRevision, args.expected_revision, 'ردیف پس از خواندن تغییر کرده است.');
  let created = false;
  if (!info.exists) {
    const base = '/api/workspace/' + context.workspaceId;
    const restore = await context.cloud(`${base}/database/${args.database_id}/restore-state`, context.token);
    if (!restore || restore.database_restore_id !== null && typeof restore.database_restore_id !== 'string') {
      throw new ToolError('UPSTREAM_ERROR', 'نسخه بازیابی پایگاه تأیید نشد.', true);
    }
    const receipt = await context.cloud(`${base}/v2/page-view/row-document`, context.token, { method: 'POST', body: {
      request_id: rowCreationRequestId(context.workspaceId, JSON.stringify([context.userId, args.database_id, args.row_id, args.idempotency_key])), database_id: args.database_id,
      database_restore_id: restore.database_restore_id ?? '00000000-0000-0000-0000-000000000000',
      row_id: args.row_id, source_view_id: info.viewId, name: 'سند ردیف',
      contribution: { kind: 'default_schema', schema_version: 'v1' },
    } });
    if (!['applied', 'already_applied'].includes(receipt?.outcome) || receipt.result?.document_id !== info.documentId ||
        receipt.result?.row_id !== args.row_id || receipt.result?.database_id !== args.database_id) {
      throw new ToolError('VERSION_CONFLICT', 'رسید ساخت سند با ردیف مطابقت ندارد.');
    }
    created = receipt.outcome === 'applied';
  }
  const state = await readNativeDocument({ ...info.native, write: true });
  try { return { row_id: args.row_id, document_id: info.documentId, has_doc: true, created,
    document_revision: state.revision }; } finally { state.doc.destroy(); }
}

function inlineMarkdown(runs) {
  return runs.map(({ insert, attributes = {} }) => {
    if (typeof insert !== 'string') return '';
    let value = insert.replace(/[\\`*_\[\]<>~]/g, '\\$&');
    if (attributes.code) value = '`' + insert.replaceAll('`', '\\`') + '`';
    if (attributes.bold) value = '**' + value + '**';
    if (attributes.italic) value = '*' + value + '*';
    if (attributes.strikethrough) value = '~~' + value + '~~';
    if (typeof attributes.href === 'string' && /^(https?:\/\/|mailto:)/i.test(attributes.href) && !/[\s()]/.test(attributes.href)) value = `[${value}](${attributes.href})`;
    return value;
  }).join('');
}

export function describeRowDocument(state, { allBlocks = false } = {}) {
  const result = readNativeDocumentBlocks(state.doc, allBlocks ? { maxBlocks: 10000, maxCharacters: 2 * 1024 * 1024 } : undefined);
  const children = new Map(), blocks = result.blocks.map((block, order) => {
    const native = state.blocks.get(block.id), text = state.texts.get(native?.get('external_id'));
    const runs = text instanceof Y.Text ? text.toDelta() : [];
    const entry = { ...block, order, children: [], ...(runs.length ? { rich_text: runs } : {}) };
    const siblings = children.get(block.parent_id) ?? []; siblings.push(entry.id); children.set(block.parent_id, siblings);
    return entry;
  });
  for (const block of blocks) block.children = children.get(block.id) ?? [];
  if (allBlocks) return { blocks, truncated: result.truncated };
  const byId = new Map(blocks.map((block) => [block.id, block])), covered = new Set();
  const valueOf = (block) => {
    const text = state.texts.get(state.blocks.get(block.id)?.get('external_id'));
    return text instanceof Y.Text ? inlineMarkdown(text.toDelta()) : block.text;
  };
  const markdown = []; let complete = !result.truncated;
  for (const block of blocks) {
    const native = state.blocks.get(block.id), text = state.texts.get(native?.get('external_id'));
    const value = valueOf(block);
    if (block.parent_id !== state.rootId) { if (!covered.has(block.id)) complete = false; continue; }
    switch (block.type) {
      case 'paragraph': markdown.push(value); break;
      case 'heading': markdown.push('#'.repeat(Math.min(3, Math.max(1, Number(block.data.level) || 1))) + ' ' + value); break;
      case 'bulleted_list': markdown.push('- ' + value); break;
      case 'numbered_list': markdown.push('1. ' + value); break;
      case 'todo_list': markdown.push(`- [${block.data.checked ? 'x' : ' '}] ${value}`); break;
      case 'quote': markdown.push(value.split('\n').map((line) => '> ' + line).join('\n')); break;
      case 'divider': markdown.push('---'); break;
      case 'code': markdown.push('```\n' + block.text + '\n```'); break;
      case 'math_equation': markdown.push('$$\n' + block.data.formula + '\n$$'); break;
      case 'image':
      case 'file': {
        const { url, caption, name } = block.data;
        if (typeof url !== 'string' || !/^(https?:\/\/|mailto:)/i.test(url) || /[\s()]/.test(url)) { complete = false; break; }
        const label = String(caption ?? name ?? '').replace(/[\\\[\]]/g, '\\$&');
        markdown.push((block.type === 'image' ? '!' : '') + `[${label}](${url})`); break;
      }
      case 'simple_table': {
        const rows = block.children.map((id) => byId.get(id));
        if (!rows.length || rows.some((row) => row?.type !== 'simple_table_row')) { complete = false; break; }
        const cells = rows.map((row) => row.children.map((id) => {
          const cell = byId.get(id), paragraph = cell?.children.length === 1 && byId.get(cell.children[0]);
          if (cell?.type !== 'simple_table_cell' || paragraph?.type !== 'paragraph' || paragraph.children.length) { complete = false; return ''; }
          covered.add(row.id); covered.add(cell.id); covered.add(paragraph.id);
          const value = valueOf(paragraph);
          if (value.includes('\n') || paragraph.rich_text?.some((run) => Object.keys(run.attributes ?? {}).length)) complete = false;
          return value.replaceAll('|', '\\|').replaceAll('\n', ' ');
        }));
        const width = cells[0].length;
        if (!width || cells.some((row) => row.length !== width)) { complete = false; break; }
        const header = block.data.enable_header_row ? cells.shift() : Array(width).fill('');
        if (!block.data.enable_header_row || block.data.enable_header_column) complete = false;
        const line = (row) => '| ' + row.join(' | ') + ' |';
        markdown.push([line(header), line(Array(width).fill('---')), ...cells.map(line)].join('\n')); break;
      }
      default: complete = false;
    }
    if (text instanceof Y.Text && text.toDelta().some((run) => Object.keys(run.attributes ?? {}).some((key) =>
      !['bold', 'italic', 'strikethrough', 'code', 'href'].includes(key)))) complete = false;
  }
  return { blocks, markdown: markdown.join('\n\n'), markdown_complete: complete, truncated: result.truncated };
}
