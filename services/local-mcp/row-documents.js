import { createHash } from 'node:crypto';
import * as Y from 'yjs';
import { readNativeDatabase } from './native-database.js';
import { readNativeRow } from './native-row.js';
import { appendDocumentBlocks, describeNativeBlock, exportSimpleMarkdown, parseSimpleMarkdown,
  readNativeDocument, updateDocumentBlock } from './native-document.js';
import { requireRevision } from './native-revision.js';
import { ToolError } from './tool-query.js';

// The web editor derives row document and metadata IDs with UUID v5.
export function rowMetaId(rowId, key) {
  const namespace = Buffer.from(rowId.replaceAll('-', ''), 'hex');
  if (namespace.length !== 16) throw new ToolError('VALIDATION_ERROR', 'شناسه ردیف معتبر نیست.');
  const bytes = createHash('sha1').update(namespace).update(key).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 80; bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

async function setDocumentNonempty(native, rowId) {
  const context = { ...native, rowId };
  const row = await readNativeRow({ ...context, write: true });
  try {
    const key = rowMetaId(rowId, 'is_document_empty');
    let meta = row.doc.getMap('data').get('meta');
    if (meta instanceof Y.Map && meta.get(key) === false) return;
    if (meta !== undefined && !(meta instanceof Y.Map)) throw new ToolError('VERSION_CONFLICT', 'فراداده ردیف معتبر نیست.');
    const before = Y.encodeStateVector(row.doc);
    row.doc.transact(() => {
      if (!meta) { meta = new Y.Map(); row.doc.getMap('data').set('meta', meta); }
      meta.set(key, false);
    }, 'hambaft-mcp');
    const current = await readNativeRow({ ...context, write: true });
    try { requireRevision(current.revision, row.revision, 'ردیف هنگام ثبت سند تغییر کرده است.'); }
    finally { current.doc.destroy(); }
    await native.cloud('/api/workspace/v1/' + native.workspaceId + '/collab/' + rowId + '/web-update', native.token,
      { method: 'POST', body: { collab_type: 4, doc_state: Array.from(Y.encodeStateAsUpdate(row.doc, before)) } });
  } finally { row.doc.destroy(); }
}

export async function rowDocumentTool(name, args, context, { databaseAccess, assertPageWritable, pageInfo }) {
  const { cloud, token, workspaceId } = context;
  const base = '/api/workspace/' + workspaceId;
  const native = { cloud, token, workspaceId, databaseId: args.database_id };
  const writing = !['get_row_document', 'get_row_document_blocks', 'export_row_document_markdown'].includes(name);
  await databaseAccess(cloud, token, base, args.database_id, writing);
  const row = await readNativeRow({ ...native, rowId: args.row_id, write: writing });
  let rowRevision;
  try { rowRevision = row.revision; } finally { row.doc.destroy(); }
  const db = await readNativeDatabase(native);
  let sourceView;
  try {
    const views = db.database.get('views');
    sourceView = args.view_id ?? db.database.get('metas')?.get('iid');
    const view = views.get(sourceView);
    const orders = view instanceof Y.Map && view.get('row_orders');
    if (!(orders instanceof Y.Array) || !orders.toArray().some((r) => r?.id === args.row_id && !r.is_deleted)) {
      throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف در نمای فعال پایگاه پیدا نشد.');
    }
  } finally { db.doc.destroy(); }
  const documentId = rowMetaId(args.row_id, 'document_id');
  const exists = await cloud(base + '/collab/' + args.row_id + '/row-document-collab-exists', token);
  if (typeof exists?.exists !== 'boolean') throw new ToolError('UPSTREAM_ERROR', 'وجود سند ردیف تأیید نشد.', true);
  if (name === 'create_row_document') {
    requireRevision(rowRevision, args.expected_revision, 'ردیف پس از خواندن تغییر کرده است.');
    if (exists.exists) return { document_id: documentId, already_exists: true };
    await assertPageWritable(cloud, token, base, sourceView);
    await cloud(base + '/orphaned-view', token, { method: 'POST', body: { document_id: documentId,
      row_document_source: { database_id: args.database_id, database_view_id: sourceView, row_id: args.row_id } } });
    try {
      const page = await pageInfo(cloud, token, base, documentId);
      const source = page?.extra?.row_document?.source;
      if (source?.database_id !== args.database_id || source?.row_id !== args.row_id || source?.database_view_id !== sourceView) {
        throw new Error('row document source not confirmed');
      }
      const document = await readNativeDocument({ cloud, token, workspaceId, pageId: documentId });
      try { return { document_id: documentId, revision: document.revision }; } finally { document.doc.destroy(); }
    } catch (error) {
      throw new ToolError('PARTIAL_FAILURE', 'ساخت سند ارسال شد اما اتصال آن به ردیف تأیید نشد.', false,
        { document_id: documentId, row_id: args.row_id, cause: error.code ?? 'UPSTREAM_ERROR' });
    }
  }
  if (!exists.exists) {
    if (!writing) return { document_id: documentId, exists: false };
    throw new ToolError('RESOURCE_NOT_FOUND', 'ابتدا سند ردیف را بسازید.');
  }
  const documentContext = { cloud, token, workspaceId, pageId: documentId };
  const document = await readNativeDocument({ ...documentContext, write: writing });
  try {
    if (!writing) {
      const blocks = document.rootChildren.toArray();
      if (blocks.length > 100) throw new ToolError('LIMIT_EXCEEDED', 'سند بیش از ۱۰۰ بلاک دارد.');
      if (name === 'export_row_document_markdown') return { document_id: documentId,
        markdown: exportSimpleMarkdown(document), revision: document.revision };
      return { document_id: documentId, exists: true, revision: document.revision,
        blocks: blocks.map((id) => describeNativeBlock(document, id)) };
    }
    requireRevision(document.revision, args.expected_revision, 'سند ردیف پس از خواندن تغییر کرده است.');
  } finally { document.doc.destroy(); }
  const result = name === 'update_row_document'
    ? await updateDocumentBlock(documentContext, args.block_id, args.text, args.expected_revision)
    : await appendDocumentBlocks(documentContext, name === 'append_row_document_markdown'
      ? parseSimpleMarkdown(args.markdown, { inline: true }) : args.blocks, args.expected_revision);
  try { await setDocumentNonempty(native, args.row_id); }
  catch (error) { throw new ToolError('PARTIAL_FAILURE', 'سند ویرایش شد اما نشان محتوای ردیف تأیید نشد.', false,
    { document_id: documentId, row_id: args.row_id, cause: error.code ?? 'UPSTREAM_ERROR' }); }
  return { document_id: documentId, ...result };
}
