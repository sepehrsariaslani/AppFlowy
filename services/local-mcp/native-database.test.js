import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { copyNativeViewConfiguration, deleteNativeSimpleField, describeNativeView, listDeletedRowIds, nativeViewCopyFingerprint, readNativeDatabase, restoreNativeSimpleField, updateRowOrders, mutateNativeDatabase, renameNativeField, reorderNativeFields, setNativeViewFilters, setNativeViewGroup, setNativeViewSorts, setNativeViewVisibility } from './native-database.js';

const databaseId = '12345678-1234-4234-8234-123456789aaa';
const workspaceId = '12345678-1234-4234-8234-123456789abc';
const row = '12345678-1234-4234-8234-123456789bbb';

test('writes the shared native filter format for grid, board and gallery views',()=>{
  const f=fixture(), state={doc:f.doc,database:f.database};
  try {
    for (const [id,field] of f.database.get('fields')) { field.set('id',id); field.set('ty',0); }
    for (const [id,layout] of [['v1',0],['v2',1]]) {
      const view=f.database.get('views').get(id);
      view.set('layout',layout);
      setNativeViewFilters(state,id,'and',[{field_id:'a',condition:'equals',value:'test'}]);
      assert.equal(view.get('filters').get(0).get('content'),'test');
    }
    const view=f.database.get('views').get('v2');
    view.set('layout',5);
    setNativeViewFilters(state,'v2','and',[{field_id:'a',condition:'contains',value:'gallery'}]);
    assert.equal(view.get('filters').get(0).get('content'),'gallery');
    view.set('layout',2);
    assert.throws(()=>setNativeViewFilters(state,'v2','and',[]));
  } finally { f.doc.destroy(); }
});

function fixture() {
  const doc = new Y.Doc();
  const database = new Y.Map();
  doc.getMap('data').set('database', database);
  database.set('id', databaseId);
  database.set('views', new Y.Map());
  database.set('fields', new Y.Map());
  for (const id of ['a', 'b']) {
    const field = new Y.Map();
    database.get('fields').set(id, field);
    field.set('name', id);
  }
  for (const id of ['v1', 'v2']) {
    const view = new Y.Map();
    database.get('views').set(id, view);
    view.set('id', id);
    view.set('database_id', databaseId);
    view.set('field_settings', new Y.Map());
    view.set('sorts', new Y.Array());
    const rows = new Y.Array();
    const fields = new Y.Array();
    view.set('row_orders', rows);
    view.set('field_orders', fields);
    rows.push([{ id: row, height: 36 }]);
    fields.push([{ id: 'a' }, { id: 'b' }]);
  }
  let writes = 0;
  const cloud = async (path, token, options = {}) => {
    if (path.endsWith('/web-update')) {
      writes++;
      Y.applyUpdate(doc, Uint8Array.from(options.body.doc_state));
      return null;
    }
    return { object_id: databaseId, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(doc)) };
  };
  return { doc, database, cloud, writes: () => writes };
}

test('backs up and restores fields containing Cloud-style plain objects', () => {
  const f = fixture(), state = { doc: f.doc, database: f.database };
  const field = f.database.get('fields').get('b'), metadata = { content: 'value' };
  f.database.get('fields').get('a').set('id', 'a');
  f.database.get('fields').get('a').set('ty', 0);
  field.set('id', 'b'); field.set('ty', 5); field.set('metadata', metadata);
  Object.setPrototypeOf(metadata, null);
  const setting = new Y.Map();
  f.database.get('views').get('v1').get('field_settings').set('b', setting);
  setting.set('visibility', 2);
  try {
    const unsafe = new Y.Doc();
    try { assert.throws(() => unsafe.getMap('snapshot').set('field', field.clone()), /Unexpected content type/); }
    finally { unsafe.destroy(); }
    const snapshot = deleteNativeSimpleField(state, 'b');
    assert.equal(f.database.get('fields').has('b'), false);
    restoreNativeSimpleField(state, 'b', snapshot);
    assert.equal(f.database.get('fields').get('b').get('metadata').content, 'value');
    assert.equal(f.database.get('views').get('v1').get('field_settings').get('b').get('visibility'), 2);
    for (const view of f.database.get('views').values()) assert.deepEqual(view.get('field_orders').toArray().map((x) => x.id), ['a', 'b']);
  } finally { f.doc.destroy(); }
});

test('soft deletes and restores rows in all views using sync updates', async () => {
  const f = fixture();
  const ctx = { cloud: f.cloud, token: 'test', workspaceId, databaseId };
  const initial = await readNativeDatabase(ctx);
  const revision = initial.revision;
  initial.doc.destroy();
  const after = await updateRowOrders(ctx, [row], true, revision);
  for (const view of f.database.get('views').values()) assert.equal(view.get('row_orders').get(0).is_deleted, true);
  const deleted = await readNativeDatabase(ctx);
  assert.deepEqual(listDeletedRowIds(deleted), [row]);
  deleted.doc.destroy();
  await assert.rejects(updateRowOrders(ctx, [row], true, revision), (e) => e.code === 'VERSION_CONFLICT');
  await updateRowOrders(ctx, [row], false, after);
  for (const view of f.database.get('views').values()) assert.equal(view.get('row_orders').get(0).is_deleted, undefined);
  assert.equal(f.writes(), 2);
  f.doc.destroy();
});

test('reads view settings and changes visibility without altering other views', async () => {
  const f = fixture();
  const ctx = { cloud: f.cloud, token: 'test', workspaceId, databaseId };
  const initial = await readNativeDatabase(ctx);
  const revision = initial.revision;
  assert.equal(describeNativeView(initial, 'v1').row_count, 1);
  initial.doc.destroy();
  await mutateNativeDatabase(ctx, revision, (state) => setNativeViewVisibility(state, 'v1', 'a', 'always_hidden'));
  assert.equal(f.database.get('views').get('v1').get('field_settings').get('a').get('visibility'), 2);
  assert.equal(f.database.get('views').get('v2').get('field_settings').has('a'), false);
  const current = await readNativeDatabase(ctx);
  const next = current.revision;
  current.doc.destroy();
  await mutateNativeDatabase(ctx, next, (state) => setNativeViewSorts(state, 'v1', [{ field_id: 'b', direction: 'desc' }]));
  const sort = f.database.get('views').get('v1').get('sorts').get(0);
  assert.equal(sort.get('field_id'), 'b');
  assert.equal(sort.get('condition'), 1);
  f.doc.destroy();
});

test('renames and reorders fields without losing view settings', async () => {
  const f = fixture();
  const ctx = { cloud: f.cloud, token: 'test', workspaceId, databaseId };
  const initial = await readNativeDatabase(ctx);
  const revision = initial.revision;
  initial.doc.destroy();
  const next = await mutateNativeDatabase(ctx, revision, (state) => renameNativeField(state, 'a', 'نام'));
  await mutateNativeDatabase(ctx, next, (state) => reorderNativeFields(state, ['b', 'a']));
  assert.equal(f.database.get('fields').get('a').get('name'), 'نام');
  for (const view of f.database.get('views').values()) {
    assert.deepEqual(view.get('field_orders').toArray().map((entry) => entry.id), ['b', 'a']);
  }
  f.doc.destroy();
});

test('groups a view using editor-compatible select and checkbox columns', async () => {
  const f = fixture(), ctx = { cloud: f.cloud, token: 'test', workspaceId, databaseId };
  const fields = f.database.get('fields'), view = f.database.get('views').get('v1');
  fields.get('a').set('ty', 5);
  fields.get('b').set('ty', 3);
  const types = new Y.Map(), options = new Y.Map();
  fields.get('b').set('type_option', types); types.set('3', options);
  options.set('content', JSON.stringify({ options: [{ id: 'todo', name: 'کار' }] }));
  view.set('layout', 0);
  const revision = async () => { const s = await readNativeDatabase(ctx); try { return s.revision; } finally { s.doc.destroy(); } };
  try {
    await mutateNativeDatabase(ctx, await revision(), (state) => setNativeViewGroup(state, 'v1', 'b'));
    const group = view.get('groups').get(0);
    assert.equal(group.get('field_id'), 'b');
    assert.deepEqual(group.get('groups').toArray().map((c) => c.get('id')), ['b', 'todo']);
    assert.equal(view.get('layout_settings').get('0').get('hide_empty_groups'), true);
    await mutateNativeDatabase(ctx, await revision(), (state) => setNativeViewGroup(state, 'v1', 'a'));
    assert.deepEqual(view.get('groups').get(0).get('groups').toArray().map((c) => c.get('id')), ['Yes', 'No']);
    await mutateNativeDatabase(ctx, await revision(), (state) => setNativeViewGroup(state, 'v1'));
    assert.equal(view.get('groups').length, 0);
    view.set('layout', 1);
    await assert.rejects(mutateNativeDatabase(ctx, await revision(), (state) => setNativeViewGroup(state, 'v1')), (e) => e.code === 'VALIDATION_ERROR');
  } finally { f.doc.destroy(); }
});

test('copies view settings independently and respects canonical row visibility', async () => {
  const f = fixture(), ctx = { cloud: f.cloud, token: 'test', workspaceId, databaseId };
  const views = f.database.get('views'), source = views.get('v1'), target = views.get('v2');
  source.set('layout', 0); target.set('layout', 0); source.set('is_inline', true);
  source.get('row_orders').get(0).is_deleted = true;
  const revision = async () => { const s = await readNativeDatabase(ctx); try { return s.revision; } finally { s.doc.destroy(); } };
  const state = await readNativeDatabase(ctx);
  const fingerprint = nativeViewCopyFingerprint(state, 'v1'); state.doc.destroy();
  try {
    await mutateNativeDatabase(ctx, await revision(), (s) => copyNativeViewConfiguration(s, 'v1', 'v2', fingerprint));
    assert.equal(target.get('row_orders').length, 0);
    assert.notEqual(source.get('field_orders'), target.get('field_orders'));
    assert.deepEqual(target.get('field_orders').toArray(), source.get('field_orders').toArray());
    target.get('field_orders').delete(0, 1);
    assert.equal(source.get('field_orders').length, 2);
    source.set('name', 'changed'); source.set('layout', 1);
    await assert.rejects(mutateNativeDatabase(ctx, await revision(), (s) => copyNativeViewConfiguration(s, 'v1', 'v2', fingerprint)), (e) => e.code === 'VERSION_CONFLICT');
  } finally { f.doc.destroy(); }
});
