import { createHash, randomBytes } from 'node:crypto';
import * as Y from 'yjs';
import { ToolError } from './tool-query.js';

const revisionOf = (doc) => createHash('sha256').update(Y.encodeStateAsUpdate(doc)).digest('hex');
const blockId = () => randomBytes(6).toString('base64url');
const textTypes = new Set(['paragraph', 'heading', 'quote', 'todo_list', 'bulleted_list', 'numbered_list', 'code']);

// History previews use the same Yjs update format as the web editor.
export function readDocumentVersion(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > 2 * 1024 * 1024) {
    throw new ToolError('UPSTREAM_ERROR', 'نسخه سند معتبر نیست.', true);
  }
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, bytes);
    const document = doc.getMap('data').get('document');
    const blocks = document instanceof Y.Map && document.get('blocks');
    const meta = document instanceof Y.Map && document.get('meta');
    const children = meta instanceof Y.Map && meta.get('children_map');
    const texts = meta instanceof Y.Map && meta.get('text_map');
    const rootId = document instanceof Y.Map && document.get('page_id');
    const root = blocks instanceof Y.Map && blocks.get(rootId);
    if (doc.store.pendingStructs || doc.store.pendingDs || !(root instanceof Y.Map) || root.get('ty') !== 'page' ||
        !(children instanceof Y.Map) || !(texts instanceof Y.Map)) throw new Error('invalid');
    const result = [], seen = new Set([rootId]);
    let characters = 0, truncated = false;
    function visit(parent, depth) {
      const list = children.get(parent.get('children'));
      if (!(list instanceof Y.Array) || depth > 20) throw new Error('invalid children');
      for (const id of list.toArray()) {
        if (result.length >= 500 || characters >= 100000) { truncated = true; return; }
        const block = blocks.get(id);
        if (typeof id !== 'string' || seen.has(id) || !(block instanceof Y.Map) || block.get('parent') !== parent.get('id')) throw new Error('invalid block');
        seen.add(id);
        const text = texts.get(block.get('external_id'));
        const value = text instanceof Y.Text ? text.toString() : '';
        const clipped = value.slice(0, 100000 - characters);
        characters += clipped.length;
        if (clipped.length !== value.length) truncated = true;
        let data = {};
        try { data = JSON.parse(block.get('data') ?? '{}'); } catch { throw new Error('invalid data'); }
        result.push({ id, parent_id: parent.get('id'), type: block.get('ty'), text: clipped, data });
        if (children.has(block.get('children'))) visit(block, depth + 1);
      }
    }
    visit(root, 0);
    return { blocks: result, truncated };
  } catch (error) {
    if (error instanceof ToolError) throw error;
    throw new ToolError('VERSION_CONFLICT', 'ساختار نسخه سند کامل یا سازگار نیست.');
  } finally { doc.destroy(); }
}

export async function readNativeDocument({ cloud, token, workspaceId, pageId, write = false }) {
  const permission = await cloud('/api/workspace/' + workspaceId + '/collab/' + pageId + '/permission?collab_type=0', token);
  if (permission?.object_id !== pageId || permission.collab_type !== 0 || !permission.can_read || write && !permission.can_write) {
    throw new ToolError('PERMISSION_DENIED', 'مجوز لازم برای سند تأیید نشد.');
  }
  const state = await cloud('/api/workspace/v1/' + workspaceId + '/collab/' + pageId + '?collab_type=0', token);
  if (state?.object_id !== pageId || ![0, 1].includes(state.version) || !Array.isArray(state.doc_state) ||
      !state.doc_state.length || state.doc_state.some((b) => !Number.isInteger(b) || b < 0 || b > 255)) {
    throw new ToolError('UPSTREAM_ERROR', 'وضعیت همگام‌سازی سند معتبر نیست.', true);
  }
  const doc = new Y.Doc();
  try {
    (state.version === 1 ? Y.applyUpdateV2 : Y.applyUpdate)(doc, Uint8Array.from(state.doc_state));
    const document = doc.getMap('data').get('document');
    if (doc.store.pendingStructs || doc.store.pendingDs || !(document instanceof Y.Map)) throw new Error('incomplete');
    const pageId = document.get('page_id');
    const blocks = document.get('blocks');
    const meta = document.get('meta');
    const children = meta instanceof Y.Map && meta.get('children_map');
    const texts = meta instanceof Y.Map && meta.get('text_map');
    const root = blocks instanceof Y.Map && blocks.get(pageId);
    const rootChildren = root instanceof Y.Map && children instanceof Y.Map && children.get(root.get('children'));
    if (!(root instanceof Y.Map) || root.get('ty') !== 'page' || !(rootChildren instanceof Y.Array) || !(texts instanceof Y.Map)) {
      throw new Error('invalid structure');
    }
    return { doc, blocks, children, texts, rootId: pageId, rootChildren, revision: revisionOf(doc) };
  } catch {
    doc.destroy();
    throw new ToolError('VERSION_CONFLICT', 'ساختار همگام‌سازی سند کامل یا سازگار نیست.', true);
  }
}

export function containsDocumentBlock(state, id) {
  const seen = new Set();
  while (id !== state.rootId && !seen.has(id) && seen.size < 50) {
    seen.add(id);
    const block = state.blocks.get(id);
    if (!(block instanceof Y.Map)) return false;
    const parentId = block.get('parent');
    const parent = state.blocks.get(parentId);
    const children = parent instanceof Y.Map && state.children.get(parent.get('children'));
    if (!(children instanceof Y.Array) || !children.toArray().includes(id)) return false;
    id = parentId;
  }
  return id === state.rootId && seen.size > 0;
}

export function appendNativeBlocks(state, blocks) {
  // Match the web editor's block, child-list and text-map representation.
  for (const block of blocks) {
    if (!textTypes.has(block.type) && block.type !== 'divider') throw new ToolError('UNSUPPORTED_CAPABILITY', 'نوع بلاک پشتیبانی نمی‌شود.');
    if (block.type !== 'divider' && typeof block.text !== 'string' || block.type === 'divider' && block.text) {
      throw new ToolError('VALIDATION_ERROR', 'متن بلاک معتبر نیست.');
    }
    if (block.level !== undefined && block.type !== 'heading' || block.checked !== undefined && block.type !== 'todo_list') {
      throw new ToolError('VALIDATION_ERROR', 'تنظیمات بلاک با نوع آن سازگار نیست.');
    }
  }
  const ids = [];
  state.doc.transact(() => {
    for (const block of blocks) {
      let id;
      do { id = blockId(); } while (state.blocks.has(id) || state.children.has(id) || state.texts.has(id));
      const entry = new Y.Map();
      entry.set('id', id);
      entry.set('ty', block.type);
      entry.set('parent', state.rootId);
      entry.set('children', id);
      const data = block.type === 'heading' ? { level: block.level ?? 1 }
        : block.type === 'todo_list' ? { checked: block.checked ?? false } : {};
      entry.set('data', JSON.stringify(data));
      state.blocks.set(id, entry);
      state.children.set(id, new Y.Array());
      if (textTypes.has(block.type)) {
        entry.set('external_id', id);
        entry.set('external_type', 'text');
        const text = new Y.Text();
        state.texts.set(id, text);
        if (block.text) text.insert(0, block.text);
      }
      state.rootChildren.push([id]);
      ids.push(id);
    }
  }, 'hambaft-mcp');
  return ids;
}

export async function appendDocumentBlocks(context, blocks, expectedRevision) {
  return mutateDocument(context, expectedRevision, (state) => ({ block_ids: appendNativeBlocks(state, blocks) }));
}

export function updateNativeBlock(state, blockId, text) {
  const block = state.blocks.get(blockId);
  if (!(block instanceof Y.Map) || !textTypes.has(block.get('ty')) || block.get('external_type') !== 'text') {
    throw new ToolError('RESOURCE_NOT_FOUND', 'بلاک متنی پیدا نشد.');
  }
  const value = state.texts.get(block.get('external_id'));
  if (!(value instanceof Y.Text) || value.toDelta().some((part) => typeof part.insert !== 'string' || Object.keys(part.attributes ?? {}).length)) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'ویرایش مستقیم متن قالب‌دار یا دارای اشاره پشتیبانی نمی‌شود.');
  }
  state.doc.transact(() => {
    if (value.length) value.delete(0, value.length);
    if (text) value.insert(0, text);
  }, 'hambaft-mcp');
  return { block_id: blockId };
}

export async function updateDocumentBlock(context, blockId, text, expectedRevision) {
  return mutateDocument(context, expectedRevision, (state) => updateNativeBlock(state, blockId, text));
}

async function mutateDocument(context, expectedRevision, mutate) {
  const state = await readNativeDocument({ ...context, write: true });
  try {
    if (state.revision !== expectedRevision) throw new ToolError('VERSION_CONFLICT', 'سند پس از خواندن تغییر کرده است.');
    const vector = Y.encodeStateVector(state.doc);
    const result = mutate(state);
    const update = Y.encodeStateAsUpdate(state.doc, vector);
    const current = await readNativeDocument({ ...context, write: true });
    try {
      if (current.revision !== expectedRevision) throw new ToolError('VERSION_CONFLICT', 'سند هنگام ویرایش تغییر کرده است.');
    } finally { current.doc.destroy(); }
    await context.cloud('/api/workspace/v1/' + context.workspaceId + '/collab/' + context.pageId + '/web-update', context.token, {
      method: 'POST', body: { collab_type: 0, doc_state: Array.from(update) },
    });
    return { page_id: context.pageId, ...result };
  } finally { state.doc.destroy(); }
}
