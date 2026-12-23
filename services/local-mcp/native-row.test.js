import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { appendNativeRowMedia, nativeRowMetaKey, readNativeMediaItems, readNativeRow, updateNativeRow, updateNativeRowMetadata } from './native-row.js';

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

test('writes editor-compatible row metadata with revision and permission checks',async()=>{
  const f=fixture(), context={cloud:f.cloud,token:'test',workspaceId,databaseId,rowId};
  const meta=new Y.Map();
  f.doc.getMap('data').set('meta',meta);
  meta.set('unrelated','preserve');
  const revision=async()=>{const state=await readNativeRow(context);try {return state.revision;} finally {state.doc.destroy();}};
  try {
    const iconKey=nativeRowMetaKey(rowId,'icon_id'), coverKey=nativeRowMetaKey(rowId,'cover_id');
    assert.equal(iconKey,'c9aeacc6-eb5e-5927-b925-8a4f6bba55c7');
    assert.equal(coverKey,'cdb080c6-4e88-5963-a06d-a64401f43e0d');
    assert.throws(()=>nativeRowMetaKey('bad','icon_id'));
    const initial=await revision(), cover=JSON.stringify({data:'https://example.com/image.jpg',cover_type:1,offset:0.5});
    await updateNativeRowMetadata(context,{icon_id:'🧩',cover_id:cover},initial,'123');
    const saved=f.doc.getMap('data').get('meta');
    assert.equal(saved.get(iconKey),'🧩');
    assert.equal(saved.get(coverKey),cover);
    assert.equal(saved.get('unrelated'),'preserve');
    assert.equal(f.row.get('last_edited_by'),'123');
    await assert.rejects(updateNativeRowMetadata(context,{icon_id:'⭐'},initial,'123'),{code:'VERSION_CONFLICT'});
    await updateNativeRowMetadata(context,{icon_id:'🧩',cover_id:cover},await revision(),'123');
    assert.equal(f.getWrites(),1);
    f.setWritable(false);
    await assert.rejects(updateNativeRowMetadata(context,{icon_id:null},await revision(),'123'),{code:'PERMISSION_DENIED'});
    f.setWritable(true);
    await updateNativeRowMetadata(context,{icon_id:null,cover_id:null},await revision(),'123');
    assert.equal(saved.has(iconKey),false);
    assert.equal(saved.has(coverKey),false);
    const dropped={...context,cloud:async(path,token,options)=>path.endsWith('/web-update') ? null : f.cloud(path,token,options)};
    await assert.rejects(updateNativeRowMetadata(dropped,{icon_id:'⭐'},await revision(),'123'),{code:'PARTIAL_FAILURE'});
  } finally {f.doc.destroy();}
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
