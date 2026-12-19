import { createHash, randomBytes, randomUUID } from 'node:crypto';
import protobuf from 'protobufjs/light.js';
import * as Y from 'yjs';
import { mutateNativeDatabase, readNativeDatabase } from './native-database.js';
import { appendNativeBlocks, mutateDocument, readNativeDocument } from './native-document.js';
import { ensureRowDocument, markRowDocumentNonempty, resolveRowDocument } from './row-document.js';
import { prepareRowTree } from './row-document-operations.js';
import { requireRevision, withNativeWriteLock } from './native-revision.js';
import { ToolError } from './tool-query.js';

// The editor and Desktop share DocumentDataPB snapshots in database metas.
const schema = { nested: {
  DocumentDataPB: { fields: { page_id: { type: 'string', id: 1 }, blocks: { keyType: 'string', type: 'BlockPB', id: 2 }, meta: { type: 'MetaPB', id: 3 } } },
  BlockPB: { fields: Object.fromEntries(['id', 'ty', 'data', 'parent_id', 'children_id', 'external_id', 'external_type'].map((name, i) => [name, { type: 'string', id: i + 1 }])) },
  MetaPB: { fields: { children_map: { keyType: 'string', type: 'ChildrenPB', id: 1 }, text_map: { keyType: 'string', type: 'string', id: 2 } } },
  ChildrenPB: { fields: { children: { rule: 'repeated', type: 'string', id: 1 } } },
} };
const documentType = protobuf.Root.fromJSON(schema).lookupType('DocumentDataPB');
const prefix = 'row_template_v2:', projection = 'row_templates', hashKey = 'row_templates_projection_sha256', defaultKey = 'default_row_template';
const hash = (value) => createHash('sha256').update(value).digest('hex');
const blockId = () => randomBytes(6).toString('base64url');
const safeTypes = new Set(['paragraph', 'heading', 'bulleted_list', 'numbered_list', 'todo_list', 'toggle_list', 'callout', 'quote', 'divider', 'code',
  'math_equation', 'simple_table', 'simple_table_row', 'simple_table_cell', 'image', 'file', 'simple_columns', 'simple_column']);
const invalid = () => new ToolError('UNSUPPORTED_CAPABILITY', 'ساختار قالب برای رونوشت امن پشتیبانی نمی‌شود.');
const parse = (value) => { try { return JSON.parse(value); } catch { throw invalid(); } };

function templateEntries(metas) {
  const entries = new Map();
  for (const [key, value] of metas?.entries() ?? []) {
    if (!key.startsWith(prefix) || typeof value !== 'string') continue;
    let item; try { item = JSON.parse(value); } catch { continue; }
    const id = key.slice(prefix.length);
    if (item === null || item?.template_id === id) entries.set(id, item);
  }
  return entries;
}

export function readRowTemplates(metas) {
  const json = metas?.get(projection) ?? '';
  if (typeof json !== 'string') throw invalid();
  const records = json ? parse(json) : [];
  if (!Array.isArray(records) || records.some((item) => !item?.template_id)) throw invalid();
  const storedHash = metas?.get(hashKey);
  if (typeof storedHash === 'string' && storedHash !== hash(json)) return records;
  const entries = templateEntries(metas);
  const merged = [];
  for (const record of records) {
    const next = entries.has(record.template_id) ? entries.get(record.template_id) : record;
    entries.delete(record.template_id); if (next) merged.push(next);
  }
  for (const id of [...entries.keys()].sort()) if (entries.get(id)) merged.push(entries.get(id));
  return merged;
}

export function writeRowTemplates(metas, records) {
  const before = new Map(readRowTemplates(metas).map((item) => [item.template_id, item]));
  const previousJson = metas.get(projection) ?? '', previousHash = metas.get(hashKey);
  if (typeof previousHash === 'string' && previousHash !== hash(previousJson)) {
    // Import legacy edits and tombstones before writing the v2 projection.
    for (const [id, item] of templateEntries(metas)) before.set(id, item);
  }
  for (const item of records) {
    if (JSON.stringify(before.get(item.template_id)) !== JSON.stringify(item)) metas.set(prefix + item.template_id, JSON.stringify(item));
    before.delete(item.template_id);
  }
  for (const id of before.keys()) metas.set(prefix + id, 'null');
  const json = JSON.stringify(records);
  metas.set(projection, json); metas.set(hashKey, hash(json));
}

export function encodeRowTemplateSnapshot(state) {
  const blocks = {}, children_map = {}, text_map = {};
  for (const [id, block] of state.blocks.entries()) {
    if (!(block instanceof Y.Map)) throw invalid();
    const childKey = block.get('children'), external = block.get('external_id');
    blocks[id] = { id, ty: block.get('ty') ?? '', data: block.get('data') ?? '{}', parent_id: block.get('parent') ?? '',
      children_id: childKey ?? '', external_id: external ?? '', external_type: block.get('external_type') ?? '' };
    const children = state.children.get(childKey);
    if (!(children instanceof Y.Array)) throw invalid();
    children_map[childKey] = { children: children.toArray() };
    if (external) {
      const text = state.texts.get(external);
      if (!(text instanceof Y.Text)) throw invalid();
      text_map[external] = JSON.stringify(text.toDelta());
    }
  }
  const snapshot = { page_id: state.rootId, blocks, meta: { children_map, text_map } };
  validateRowTemplateSnapshot(snapshot);
  const bytes = Array.from(documentType.encode(snapshot).finish());
  if (bytes.length > 1024 * 1024) throw new ToolError('LIMIT_EXCEEDED', 'حجم قالب از سقف مجاز بیشتر است.');
  return bytes;
}

export function decodeRowTemplateSnapshot(bytes) {
  if (!Array.isArray(bytes) || !bytes.length || bytes.length > 1024 * 1024 || bytes.some((b) => !Number.isInteger(b) || b < 0 || b > 255)) throw invalid();
  let snapshot;
  try { snapshot = documentType.toObject(documentType.decode(Uint8Array.from(bytes)), { defaults: true }); } catch { throw invalid(); }
  validateRowTemplateSnapshot(snapshot);
  return snapshot;
}

function isEmptySnapshot(bytes) {
  const snapshot = decodeRowTemplateSnapshot(bytes);
  return Object.values(snapshot.blocks).every((block) => block.id === snapshot.page_id ||
    block.ty === 'paragraph' && !JSON.parse(snapshot.meta.text_map[block.external_id] ?? '[]').some((part) => part.insert.length));
}

function validateRowTemplateSnapshot(snapshot) {
  const { page_id: root, blocks, meta } = snapshot;
  if (!root || blocks?.[root]?.ty !== 'page' || !meta?.children_map || !meta.text_map) throw invalid();
  const seen = new Set(), textIds = new Set();
  function visit(id, parent, depth) {
    if (seen.has(id) || seen.size >= 500 || depth > 32) throw invalid();
    const block = blocks[id];
    if (!block || block.id !== id || (id !== root && (block.parent_id !== parent || !safeTypes.has(block.ty)))) throw invalid();
    seen.add(id);
    const data = parse(block.data || '{}');
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw invalid();
    if (['image', 'file'].includes(block.ty)) {
      let url; try { url = new URL(data.url); } catch { throw invalid(); }
      // Workspace uploads require copying storage ownership. A URL alone is insufficient.
      if (url.protocol !== 'https:' || url.username || url.password || data.source === 'upload' || data.url_type === 2) throw invalid();
    }
    if (block.external_id) {
      if (textIds.has(block.external_id)) throw invalid();
      textIds.add(block.external_id);
      const delta = parse(meta.text_map[block.external_id]);
      if (!Array.isArray(delta) || delta.some((op) => typeof op?.insert !== 'string')) throw invalid();
    }
    const order = meta.children_map[block.children_id]?.children;
    if (!Array.isArray(order)) throw invalid();
    for (const child of order) visit(child, id, depth + 1);
  }
  visit(root, '', 0);
  if (seen.size !== Object.keys(blocks).length) throw invalid();
}

export function insertRowTemplateSnapshot(state, snapshot) {
  validateRowTemplateSnapshot(snapshot);
  const root = snapshot.blocks[snapshot.page_id], ids = new Map(), allocated = new Set();
  for (const id of Object.keys(snapshot.blocks)) {
    if (id === snapshot.page_id) continue;
    let next; do { next = blockId(); } while (state.blocks.has(next) || state.children.has(next) || state.texts.has(next) || allocated.has(next));
    ids.set(id, next); allocated.add(next);
  }
  const target = (id) => id === snapshot.page_id ? state.rootId : ids.get(id);
  const roots = snapshot.meta.children_map[root.children_id].children.map(target);
  state.doc.transact(() => {
    for (const [id, next] of ids) {
      const source = snapshot.blocks[id], block = new Y.Map(), children = new Y.Array();
      state.blocks.set(next, block); state.children.set(next, children);
      block.set('id', next); block.set('ty', source.ty); block.set('data', source.data || '{}');
      block.set('parent', target(source.parent_id)); block.set('children', next);
      const order = snapshot.meta.children_map[source.children_id].children.map(target);
      if (order.length) children.push(order);
      if (source.external_id) {
        const text = new Y.Text(); state.texts.set(next, text);
        text.applyDelta(parse(snapshot.meta.text_map[source.external_id]));
        block.set('external_id', next); if (source.external_type) block.set('external_type', source.external_type);
      }
    }
    if (roots.length) state.rootChildren.push(roots);
  }, 'hambaft-mcp');
  return [...ids.values()];
}

async function capture(context, args, authorizeDatabase, listDatabases, attachmentPrefix) {
  if (args.source_row_id && args.blocks) throw new ToolError('VALIDATION_ERROR', 'ردیف مبدأ و بلاک‌ها هم‌زمان پذیرفته نمی‌شوند.');
  if (args.source_row_id) {
    const info = await resolveRowDocument(context, args.database_id, args.source_row_id, authorizeDatabase, listDatabases);
    if (!info.exists) throw new ToolError('RESOURCE_NOT_FOUND', 'ردیف مبدأ سند داخلی ندارد.');
    const state = await readNativeDocument(info.native);
    try { return encodeRowTemplateSnapshot(state); } finally { state.doc.destroy(); }
  }
  if (!args.blocks) throw new ToolError('VALIDATION_ERROR', 'بلاک یا ردیف مبدأ لازم است.');
  const doc = new Y.Doc(), document = new Y.Map(), blocks = new Y.Map(), meta = new Y.Map(), children = new Y.Map(), texts = new Y.Map();
  const rootId = blockId(), root = new Y.Map(), rootChildren = new Y.Array();
  doc.getMap('data').set('document', document); document.set('page_id', rootId); document.set('blocks', blocks); document.set('meta', meta);
  meta.set('children_map', children); meta.set('text_map', texts);
  blocks.set(rootId, root); root.set('id', rootId); root.set('ty', 'page'); root.set('children', rootId); children.set(rootId, rootChildren);
  const state = { doc, rootId, blocks, children, texts, rootChildren };
  try {
    const tree = await prepareRowTree(args.blocks, context, rootId, authorizeDatabase, attachmentPrefix);
    const append = (items, parent) => {
      const ids = appendNativeBlocks(state, items.map(({ children, ...block }) => block), parent);
      items.forEach((item, index) => { if (item.children?.length) append(item.children, ids[index]); });
    };
    append(tree, rootId);
    return encodeRowTemplateSnapshot(state);
  } finally { doc.destroy(); }
}

export async function executeRowTemplate(name, args, context, authorizeDatabase, listDatabases, attachmentPrefix) {
  if (name === 'create_database_row_template') args = { ...args, template_id: randomUUID() };
  const { cloud, token, workspaceId } = context;
  await authorizeDatabase(cloud, token, '/api/workspace/' + workspaceId, args.database_id, !['get_database_row_template', 'list_database_row_templates'].includes(name));
  const native = { cloud, token, workspaceId, databaseId: args.database_id };
  if (['get_database_row_template', 'list_database_row_templates'].includes(name)) {
    const state = await readNativeDatabase(native);
    try {
      const metas = state.database.get('metas'), templates = readRowTemplates(metas), defaultId = metas?.get(defaultKey) || null;
      if (name === 'list_database_row_templates') return { templates: templates.map(({ doc_data, ...item }) => item), default_template_id: defaultId, revision: state.revision };
      const template = templates.find((item) => item.template_id === args.template_id);
      if (!template) throw new ToolError('RESOURCE_NOT_FOUND', 'قالب پیدا نشد.');
      return { template, default_template_id: defaultId, revision: state.revision };
    } finally { state.doc.destroy(); }
  }
  if (name === 'apply_database_row_template') {
    const db = await readNativeDatabase(native);
    let template;
    try {
      requireRevision(db.revision, args.expected_database_revision);
      template = readRowTemplates(db.database.get('metas')).find((item) => item.template_id === args.template_id);
    } finally { db.doc.destroy(); }
    if (!template) throw new ToolError('RESOURCE_NOT_FOUND', 'قالب پیدا نشد.');
    const snapshot = decodeRowTemplateSnapshot(template.doc_data);
    const key = JSON.stringify([workspaceId, 'row-document', args.row_id]);
    return withNativeWriteLock(key, async () => {
      const info = await resolveRowDocument(context, args.database_id, args.row_id, authorizeDatabase, listDatabases, true);
      let revision = args.expected_revision;
      if (!info.exists) revision = (await ensureRowDocument(context, { ...args, idempotency_key: args.idempotency_key }, authorizeDatabase, listDatabases)).document_revision;
      const result = await mutateDocument(info.native, revision, (state) => ({ block_ids: insertRowTemplateSnapshot(state, snapshot) }));
      const saved = await readNativeDocument(info.native);
      try {
        if (result.block_ids.some((id) => !saved.blocks.has(id))) throw new ToolError('PARTIAL_FAILURE', 'بازخوانی قالب تأیید نشد.', false, { document_id: info.documentId });
        await markRowDocumentNonempty(context, args.database_id, args.row_id);
        return { row_id: args.row_id, document_id: info.documentId, revision: saved.revision, block_ids: result.block_ids };
      } finally { saved.doc.destroy(); }
    });
  }
  const bytes = name === 'create_database_row_template' || name === 'update_database_row_template' && (args.source_row_id || args.blocks)
    ? await capture(context, args, authorizeDatabase, listDatabases, attachmentPrefix) : undefined;
  await mutateNativeDatabase(native, args.expected_revision, (state) => {
    let metas = state.database.get('metas');
    if (metas !== undefined && !(metas instanceof Y.Map)) throw invalid();
    if (!metas) { metas = new Y.Map(); state.database.set('metas', metas); }
    const records = readRowTemplates(metas), index = records.findIndex((item) => item.template_id === args.template_id);
    if (name !== 'create_database_row_template' && name !== 'set_default_database_row_template' && index < 0) throw new ToolError('RESOURCE_NOT_FOUND', 'قالب پیدا نشد.');
    if (name === 'create_database_row_template') {
      const id = args.template_id;
      if (records.some((item) => item.template_id === id)) throw new ToolError('VERSION_CONFLICT', 'قالب با این شناسه وجود دارد.');
      const now = Date.now();
      records.push({ template_id: id, name: args.name, doc_view_id: '', doc_data: bytes, is_document_empty: isEmptySnapshot(bytes),
        embedded_databases: [], default_cells: [], created_at_ms: now, updated_at_ms: now });
      writeRowTemplates(metas, records);
    } else if (name === 'update_database_row_template') {
      records[index] = { ...records[index], ...(args.name ? { name: args.name } : {}),
        ...(bytes ? { doc_data: bytes, is_document_empty: isEmptySnapshot(bytes), embedded_databases: [] } : {}), updated_at_ms: Date.now() };
      writeRowTemplates(metas, records);
    } else if (name === 'delete_database_row_template') {
      records.splice(index, 1); writeRowTemplates(metas, records);
      if (metas.get(defaultKey) === args.template_id) metas.set(defaultKey, '');
    } else if (name === 'set_default_database_row_template') {
      if (args.template_id && index < 0) throw new ToolError('RESOURCE_NOT_FOUND', 'قالب پیدا نشد.');
      metas.set(defaultKey, args.template_id ?? '');
    } else throw invalid();
    return { template_id: args.template_id ?? null };
  });
  const saved = await readNativeDatabase(native);
  try {
    const records = readRowTemplates(saved.database.get('metas'));
    if (name === 'delete_database_row_template' ? records.some((item) => item.template_id === args.template_id)
      : name === 'set_default_database_row_template' ? (saved.database.get('metas').get(defaultKey) || null) !== (args.template_id ?? null)
      : !records.some((item) => item.template_id === args.template_id)) {
      throw new ToolError('PARTIAL_FAILURE', 'بازخوانی تغییر قالب تأیید نشد.', false, { template_id: args.template_id });
    }
    return { template_id: args.template_id ?? null, revision: saved.revision };
  } finally { saved.doc.destroy(); }
}
