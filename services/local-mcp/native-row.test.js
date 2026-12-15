import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { appendNativeRowMedia, readNativeMediaItems, readNativeRow, updateNativeRow } from './native-row.js';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const databaseId = '12345678-1234-4234-8234-123456789aaa';
const rowId = '12345678-1234-4234-8234-123456789bbb';
const related = '12345678-1234-4234-8234-123456789ccc';
const fields = [
  { id: 'name', field_type: 'RichText' },
  { id: 'done', field_type: 'Checkbox' },
  { id: 'product', field_type: 'Relation' },
];

function fixture() {
  const doc = new Y.Doc();
  const row = new Y.Map();
  doc.getMap('data').set('data', row);
  row.set('id', rowId);
  row.set('database_id', databaseId);
  row.set('cells', new Y.Map());
  const cell = new Y.Map();
  row.get('cells').set('name', cell);
  cell.set('field_type', 0);
  cell.set('data', 'قدیمی');
  let writes = 0;
  let writable = true;
  const cloud = async (path, token, options = {}) => {
    if (path.includes('/permission?')) return { object_id: rowId, collab_type: 4, can_read: true, can_write: writable };
    if (path.endsWith('/web-update')) {
      writes++;
      Y.applyUpdate(doc, Uint8Array.from(options.body.doc_state));
      return null;
    }
    return { object_id: rowId, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(doc)) };
  };
  return { doc, row, cloud, getWrites: () => writes, setWritable: (v) => { writable = v; } };
}

test('updates native cells through the web sync protocol and preserves relations', async () => {
  const f = fixture();
  const context = { cloud: f.cloud, token: 'test', workspaceId, databaseId, rowId };
  const state = await readNativeRow(context);
  const revision = state.revision;
  state.doc.destroy();
  await updateNativeRow(context, fields, { name: 'جدید', done: true, product: { row_ids: [related] } }, revision, '123');
  assert.equal(f.getWrites(), 1);
  assert.equal(f.row.get('cells').get('name').get('data'), 'جدید');
  assert.equal(f.row.get('cells').get('done').get('data'), 'true');
  assert.deepEqual(f.row.get('cells').get('product').get('data').toArray(), [related]);
  assert.equal(f.row.get('last_edited_by'), '123');
  await assert.rejects(updateNativeRow(context, fields, { name: 'دیرهنگام' }, revision, '123'), (e) => e.code === 'VERSION_CONFLICT');
  assert.equal(f.getWrites(), 1);
  f.doc.destroy();
});

test('rejects unauthorized and formatted cell updates', async () => {
  const f = fixture();
  const context = { cloud: f.cloud, token: 'test', workspaceId, databaseId, rowId };
  const state = await readNativeRow(context);
  const revision = state.revision;
  state.doc.destroy();
  f.setWritable(false);
  await assert.rejects(updateNativeRow(context, fields, { name: 'x' }, revision, '123'), (e) => e.code === 'PERMISSION_DENIED');
  f.setWritable(true);
  f.row.get('cells').get('name').set('rich_text', 'formatted');
  const current = await readNativeRow(context);
  const next = current.revision;
  current.doc.destroy();
  await assert.rejects(updateNativeRow(context, fields, { name: 'x' }, next, '123'), (e) => e.code === 'VERSION_CONFLICT');
  assert.equal(f.getWrites(), 0);
  f.doc.destroy();
});

test('appends media as the editor Y.Array and rejects stale or invalid cells', async () => {
  const f = fixture();
  const context = { cloud: f.cloud, token: 'test', workspaceId, databaseId, rowId };
  const getRevision = async () => { const s = await readNativeRow(context); try { return s.revision; } finally { s.doc.destroy(); } };
  const item = { id: 'one', name: 'سند.pdf', url: 'https://app.hambaft.ir/file', file_type: 3, upload_type: 2 };
  try {
    const revision = await getRevision();
    await appendNativeRowMedia(context, 'files', item, revision, '123');
    const s = await readNativeRow(context);
    try {
      assert.deepEqual(readNativeMediaItems(s, 'files'), [item]);
      assert.ok(s.row.get('cells').get('files').get('data') instanceof Y.Array);
      assert.throws(() => readNativeMediaItems(s, 'name'), (e) => e.code === 'VERSION_CONFLICT');
    } finally { s.doc.destroy(); }
    await assert.rejects(appendNativeRowMedia(context, 'files', { ...item, id: 'two' }, revision, '123'),
      (e) => e.code === 'VERSION_CONFLICT');
    await appendNativeRowMedia(context, 'files', { ...item, id: 'two' }, await getRevision(), '123');
    assert.equal(f.row.get('cells').get('files').get('data').length, 2);
    assert.equal(f.getWrites(), 2);
  } finally { f.doc.destroy(); }
});
