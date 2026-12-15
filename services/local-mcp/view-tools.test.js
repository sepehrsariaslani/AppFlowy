import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { readNativeDatabase } from './native-database.js';
import { executeExtended, runAudited } from './workspace-tools.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const db = '12345678-1234-4234-8234-123456789aaa';
const source = '12345678-1234-4234-8234-123456789bbb';
const target = '12345678-1234-4234-8234-123456789ccc';
const parent = '12345678-1234-4234-8234-123456789ddd';

function fixture() {
  const doc = new Y.Doc(), database = new Y.Map(), views = new Y.Map(), fields = new Y.Map();
  doc.getMap('data').set('database', database); database.set('id', db); database.set('views', views); database.set('fields', fields);
  const field = new Y.Map(); field.set('id', 'status'); field.set('ty', 5); fields.set('status', field);
  function addView(id) {
    const view = new Y.Map(); view.set('id', id); view.set('database_id', db); view.set('layout', 0);
    view.set('field_settings', new Y.Map()); view.set('row_orders', new Y.Array()); view.set('groups', new Y.Array());
    views.set(id, view);
  }
  addView(source); views.get(source).set('is_inline', true);
  let writes = 0, changeOnTrash = false;
  const trashed = new Set(), stored = {};
  const store = { async read(fn) { return fn(structuredClone(stored)); }, async update(fn) { return fn(stored); } };
  const cloud = async (path, token, options = {}) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role: 'Owner' }];
    if (path.includes('/permission?')) return { object_id: db, collab_type: 1, governing_view_id: source, can_read: true, can_write: true };
    if (path.includes('/folder?')) return { view_id: new URL(path, 'http://cloud').searchParams.get('root_view_id'), access_level: 50 };
    if (path.endsWith('/database')) return [{ id: db, views: [...views.keys()].map((id) => ({ view_id: id })) }];
    if (path.endsWith('/database-view')) { writes++; addView(target); return { view_id: target, database_id: db }; }
    if (path.endsWith('/web-update')) { writes++; Y.applyUpdate(doc, Uint8Array.from(options.body.doc_state)); return null; }
    if (path.includes('/collab/')) return { object_id: db, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(doc)) };
    if (path.endsWith('/move-to-trash')) {
      trashed.add(path.split('/').at(-2));
      if (changeOnTrash) field.set('name', 'تغییر هم‌زمان');
      return null;
    }
    if (path.endsWith('/restore-from-trash')) { trashed.delete(path.split('/').at(-2)); return null; }
    if (path.includes('/page-view/')) return { view_id: path.split('/').at(-1), parent_view_id: parent, extra: {} };
    throw new Error('Unexpected request ' + path);
  };
  return { doc, views, cloud, trashed, addView, writes: () => writes, changeOnTrash: () => { changeOnTrash = true; },
    context: { cloud, token: 'test', workspaceId: ws, userId: 'test', scope: 'read write delete', store } };
}

test('copies the real view configuration after creating a linked view', async () => {
  const f = fixture();
  const rev = async () => { const s = await readNativeDatabase({ ...f.context, databaseId: db }); try { return s.revision; } finally { s.doc.destroy(); } };
  try {
    await executeExtended('set_view_groups', { database_id: db, view_id: source, field_id: 'status', expected_revision: await rev(), idempotency_key: 'group-view-1' }, f.context);
    const args = { database_id: db, view_id: source, name: 'نسخه', expected_revision: await rev(), idempotency_key: 'copy-view-1' };
    await assert.rejects(executeExtended('duplicate_database_view', { ...args, expected_revision: '0'.repeat(64) }, f.context), (e) => e.code === 'VERSION_CONFLICT');
    const result = await executeExtended('duplicate_database_view', args, f.context);
    assert.equal(result.view_id, target);
    assert.equal(f.views.get(target).get('groups').get(0).get('field_id'), 'status');
    assert.notEqual(f.views.get(target).get('groups'), f.views.get(source).get('groups'));
    assert.equal(f.writes(), 3);
  } finally { f.doc.destroy(); }
});

test('restores the folder entry when a concurrent database edit prevents view deletion', async () => {
  const f = fixture();
  const run = (name, args) => runAudited(name, args, f.context, () => executeExtended(name, args, f.context));
  try {
    f.addView(target);
    const preview = await executeExtended('preview_changes', {
      operation: 'delete_database_view', database_id: db, view_id: target,
    }, f.context);
    f.changeOnTrash();
    await assert.rejects(run('delete_database_view', {
      preview_id: preview.preview_id, confirm: true, idempotency_key: 'delete-conflict-1',
    }), (e) => e.code === 'VERSION_CONFLICT');
    assert.equal(f.views.has(target), true);
    assert.equal(f.trashed.has(target), false);
  } finally { f.doc.destroy(); }
});

test('previews, deletes and restores a linked view while protecting the inline view', async () => {
  const f = fixture();
  const run = (name, args) => runAudited(name, args, f.context, () => executeExtended(name, args, f.context));
  try {
    f.addView(target);
    await assert.rejects(executeExtended('preview_changes', {
      operation: 'delete_database_view', database_id: db, view_id: source,
    }, f.context), (e) => e.code === 'UNSUPPORTED_CAPABILITY');
    const preview = await executeExtended('preview_changes', {
      operation: 'delete_database_view', database_id: db, view_id: target,
    }, f.context);
    const deleted = await run('delete_database_view', { preview_id: preview.preview_id, confirm: true, idempotency_key: 'delete-view-1' });
    assert.equal(f.views.has(target), false);
    assert.equal(f.trashed.has(target), true);
    const restored = await run('rollback_changes', { operation_id: deleted.operationId, confirm: true, idempotency_key: 'restore-view-1' });
    assert.equal(restored.data.restored, true);
    assert.equal(f.views.has(target), true);
    assert.equal(f.trashed.has(target), false);
  } finally { f.doc.destroy(); }
});
