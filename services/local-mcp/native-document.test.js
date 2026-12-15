import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { appendDocumentBlocks, appendNativeBlocks, readDocumentVersion, readNativeDocument, updateDocumentBlock } from './native-document.js';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const pageId = '12345678-1234-4234-8234-123456789aaa';

function fixture() {
  const doc = new Y.Doc();
  const document = new Y.Map();
  doc.getMap('data').set('document', document);
  document.set('page_id', 'root');
  const blocks = new Y.Map();
  const meta = new Y.Map();
  const children = new Y.Map();
  const texts = new Y.Map();
  document.set('blocks', blocks);
  document.set('meta', meta);
  meta.set('children_map', children);
  meta.set('text_map', texts);
  const root = new Y.Map();
  blocks.set('root', root);
  root.set('id', 'root');
  root.set('ty', 'page');
  root.set('children', 'root');
  children.set('root', new Y.Array());
  let writes = 0;
  let writable = true;
  const cloud = async (path, token, options = {}) => {
    if (path.includes('/permission')) return { object_id: pageId, collab_type: 0, can_read: true, can_write: writable };
    if (path.endsWith('/web-update')) {
      writes++;
      Y.applyUpdate(doc, Uint8Array.from(options.body.doc_state));
      return null;
    }
    return { object_id: pageId, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(doc)) };
  };
  return { doc, blocks, children, texts, cloud, writes: () => writes, deny: () => { writable = false; } };
}

test('reads historical document blocks in order and rejects corrupt snapshots', () => {
  const f = fixture();
  try {
    appendNativeBlocks({ ...f, rootId: 'root', rootChildren: f.children.get('root') }, [
      { type: 'heading', text: 'عنوان', level: 2 }, { type: 'paragraph', text: 'متن' },
    ]);
    const snapshot = Y.encodeStateAsUpdate(f.doc);
    const result = readDocumentVersion(snapshot);
    assert.deepEqual(result.blocks.map((b) => b.text), ['عنوان', 'متن']);
    assert.equal(result.blocks[0].data.level, 2); assert.equal(result.truncated, false);
    assert.throws(() => readDocumentVersion(Uint8Array.from([255])), (e) => e.code === 'VERSION_CONFLICT');
  } finally { f.doc.destroy(); }
});

test('appends editor-compatible blocks with revision and permission checks', async () => {
  const f = fixture();
  const ctx = { cloud: f.cloud, token: 'test', workspaceId, pageId };
  const initial = await readNativeDocument(ctx);
  const revision = initial.revision;
  initial.doc.destroy();
  const result = await appendDocumentBlocks(ctx, [
    { type: 'heading', text: 'عنوان', level: 2 }, { type: 'todo_list', text: 'کار', checked: true }, { type: 'divider' },
  ], revision);
  assert.deepEqual(f.children.get('root').toArray(), result.block_ids);
  const [heading, todo, divider] = result.block_ids;
  assert.equal(f.blocks.get(heading).get('data'), '{"level":2}');
  assert.equal(f.texts.get(heading).toString(), 'عنوان');
  assert.equal(f.blocks.get(todo).get('data'), '{"checked":true}');
  assert.equal(f.blocks.get(divider).has('external_id'), false);
  await assert.rejects(appendDocumentBlocks(ctx, [{ type: 'paragraph', text: 'قدیمی' }], revision), (e) => e.code === 'VERSION_CONFLICT');
  const current = await readNativeDocument(ctx);
  const newRevision = current.revision;
  current.doc.destroy();
  await updateDocumentBlock(ctx, heading, 'عنوان تازه', newRevision);
  assert.equal(f.texts.get(heading).toString(), 'عنوان تازه');
  const updated = await readNativeDocument(ctx);
  const updatedRevision = updated.revision;
  updated.doc.destroy();
  f.texts.get(heading).format(0, 1, { bold: true });
  const formatted = await readNativeDocument(ctx);
  const formattedRevision = formatted.revision;
  formatted.doc.destroy();
  await assert.rejects(updateDocumentBlock(ctx, heading, 'حذف قالب', formattedRevision), (e) => e.code === 'UNSUPPORTED_CAPABILITY');
  assert.notEqual(updatedRevision, newRevision);
  const latest = await readNativeDocument(ctx);
  const latestRevision = latest.revision;
  latest.doc.destroy();
  await assert.rejects(appendDocumentBlocks(ctx, [{ type: 'heading', text: 'نامعتبر', checked: true }], latestRevision), (e) => e.code === 'VALIDATION_ERROR');
  f.deny();
  await assert.rejects(appendDocumentBlocks(ctx, [{ type: 'paragraph', text: 'ممنوع' }], newRevision), (e) => e.code === 'PERMISSION_DENIED');
  assert.equal(f.writes(), 2);
  f.doc.destroy();
});
