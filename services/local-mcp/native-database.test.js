import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { describeNativeView, listDeletedRowIds, readNativeDatabase, updateRowOrders, mutateNativeDatabase, renameNativeField, reorderNativeFields, setNativeViewSorts, setNativeViewVisibility } from './native-database.js';

const databaseId = '12345678-1234-4234-8234-123456789aaa';
const workspaceId = '12345678-1234-4234-8234-123456789abc';
const row = '12345678-1234-4234-8234-123456789bbb';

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
