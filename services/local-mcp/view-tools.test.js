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
  const date = new Y.Map(); date.set('id', 'date'); date.set('ty', 2); fields.set('date', date);
  const amount = new Y.Map(); amount.set('id', 'amount'); amount.set('ty', 1); fields.set('amount', amount);
  const select = new Y.Map(), options = new Y.Map(), selectOptions = new Y.Map();
  select.set('id', 'phase'); select.set('ty', 3); select.set('type_option', options); options.set('3', selectOptions);
  selectOptions.set('content', JSON.stringify({ options: [{ id: 'todo', name: 'جدید' }, { id: 'done', name: 'تمام' }] }));
  fields.set('phase', select);
  const relation = new Y.Map(), relationOptions = new Y.Map(), relationType = new Y.Map();
  relation.set('id', 'product'); relation.set('ty', 10); relation.set('type_option', relationOptions);
  relationOptions.set('10', relationType); relationType.set('database_id', target); fields.set('product', relation);
  const person = new Y.Map(); person.set('id', 'owner'); person.set('ty', 15); fields.set('owner', person);
  function addView(id) {
    const view = new Y.Map(); view.set('id', id); view.set('database_id', db); view.set('layout', 0);
    const orders = new Y.Array(); orders.push([{ id: 'status' }, { id: 'date' }]); view.set('field_orders', orders);
    view.set('field_settings', new Y.Map()); view.set('row_orders', new Y.Array()); view.set('groups', new Y.Array());
    views.set(id, view);
  }
  addView(source); views.get(source).set('is_inline', true);
  let writes = 0, changeOnTrash = false, conflictOnCopyCountdown = 0, editTargetOnCopyConflict = false;
  const trashed = new Set(), stored = {};
  const store = { async read(fn) { return fn(structuredClone(stored)); }, async update(fn) { return fn(stored); } };
  const cloud = async (path, token, options = {}) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role: 'Owner' }];
    if (path.includes('/permission?')) return { object_id: db, collab_type: 1, governing_view_id: source, can_read: true, can_write: true };
    if (path.includes('/folder?')) return { view_id: new URL(path, 'http://cloud').searchParams.get('root_view_id'), access_level: 50 };
    if (path.endsWith('/database')) return [{ id: db, views: [...views.keys()].map((id) => ({ view_id: id })) }];
    if (path.endsWith('/database-view')) { writes++; addView(target); return { view_id: target, database_id: db }; }
    if (path.endsWith('/web-update')) { writes++; Y.applyUpdate(doc, Uint8Array.from(options.body.doc_state)); return null; }
    if (path.includes('/collab/')) {
      if (conflictOnCopyCountdown > 0 && --conflictOnCopyCountdown === 0) {
        if (editTargetOnCopyConflict) {
          const settings = views.get(target).get('field_settings');
          const setting = new Y.Map(); setting.set('width', 333); settings.set('status', setting);
        } else database.set('external_change', 'kept');
      }
      return { object_id: db, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(doc)) };
    }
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
    conflictOnceDuringCopy: ({ editTarget = false } = {}) => { conflictOnCopyCountdown = 3; editTargetOnCopyConflict = editTarget; },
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

test('retries one transient database revision conflict without overwriting concurrent edits', async () => {
  const f = fixture();
  const rev = async () => { const s = await readNativeDatabase({ ...f.context, databaseId: db }); try { return s.revision; } finally { s.doc.destroy(); } };
  try {
    await executeExtended('set_view_groups', { database_id: db, view_id: source, field_id: 'status', expected_revision: await rev(), idempotency_key: 'group-view-retry-1' }, f.context);
    const args = { database_id: db, view_id: source, name: 'نسخه با تعارض گذرا', expected_revision: await rev(), idempotency_key: 'copy-view-retry-1' };
    f.conflictOnceDuringCopy();
    const result = await executeExtended('duplicate_database_view', args, f.context);
    assert.equal(result.view_id, target);
    assert.equal(f.views.get(target).get('groups').get(0).get('field_id'), 'status');
    assert.equal(f.doc.getMap('data').get('database').get('external_change'), 'kept');
    assert.equal(f.writes(), 3);
  } finally { f.doc.destroy(); }
});

test('does not retry a copied view after a user changes the new destination', async () => {
  const f = fixture();
  const rev = async () => { const s = await readNativeDatabase({ ...f.context, databaseId: db }); try { return s.revision; } finally { s.doc.destroy(); } };
  try {
    await executeExtended('set_view_groups', { database_id: db, view_id: source, field_id: 'status', expected_revision: await rev(), idempotency_key: 'group-view-target-guard-1' }, f.context);
    const args = { database_id: db, view_id: source, name: 'نسخه ویرایش‌شده هم‌زمان', expected_revision: await rev(), idempotency_key: 'copy-view-target-guard-1' };
    f.conflictOnceDuringCopy({ editTarget: true });
    await assert.rejects(executeExtended('duplicate_database_view', args, f.context), (error) =>
      error.code === 'PARTIAL_FAILURE' && error.details.view_id === target && error.details.cause === 'VERSION_CONFLICT');
    assert.equal(f.views.get(target).get('field_settings').get('status').get('width'), 333);
    assert.equal(f.views.get(target).get('groups').length, 0);
    assert.equal(f.writes(), 2);
  } finally { f.doc.destroy(); }
});

test('stores nested filter groups using editor nodes and rejects oversized trees', async () => {
  const f = fixture();
  const state = await readNativeDatabase({ ...f.context, databaseId: db });
  const revision = state.revision; state.doc.destroy();
  const args = { database_id: db, view_id: source, expected_revision: revision, idempotency_key: 'filter-tree-1' };
  try {
    await executeExtended('set_view_filter_tree', { ...args, tree: {
      operator: 'or', rules: [{ field_id: 'status', condition: 'checked' }],
      groups: [{ operator: 'and', rules: [{ field_id: 'amount', condition: 'greater_than', value: '5' },
        { field_id: 'status', condition: 'unchecked' }] }],
    } }, f.context);
    const root = f.views.get(source).get('filters').get(0);
    assert.equal(root.get('filter_type'), 1);
    assert.equal(root.get('children').get(1).get('filter_type'), 0);
    assert.equal(root.get('children').get(1).get('children').get(0).get('condition'), 2);
    const current = await readNativeDatabase({ ...f.context, databaseId: db });
    const next = current.revision; current.doc.destroy();
    const many = Array.from({ length: 11 }, () => ({ field_id: 'status', condition: 'checked' }));
    await assert.rejects(executeExtended('set_view_filter_tree', { ...args, expected_revision: next, tree: {
      operator: 'and', rules: many, groups: [{ operator: 'or', rules: many }],
    } }, f.context), (e) => e.code === 'LIMIT_EXCEEDED');
    assert.equal(f.writes(), 1);
  } finally { f.doc.destroy(); }
});

test('stores selection filters with validated option IDs', async () => {
  const f = fixture();
  const state = await readNativeDatabase({ ...f.context, databaseId: db });
  const revision = state.revision; state.doc.destroy();
  const args = { database_id: db, view_id: source, expected_revision: revision, idempotency_key: 'select-filter-1' };
  try {
    await assert.rejects(executeExtended('set_view_filters', { ...args, operator: 'and',
      rules: [{ field_id: 'phase', condition: 'equals', value: 'missing' }] }, f.context), e => e.code === 'VALIDATION_ERROR');
    await executeExtended('set_view_filters', { ...args, operator: 'and',
      rules: [{ field_id: 'phase', condition: 'equals', value: 'todo, done' }] }, f.context);
    const leaf = f.views.get(source).get('filters').get(0);
    assert.equal(leaf.get('ty'), 3);
    assert.equal(leaf.get('condition'), 0);
    assert.equal(leaf.get('content'), 'todo,done');
    assert.equal(f.writes(), 1);
  } finally { f.doc.destroy(); }
});

test('validates person filters against selectable workspace members', async () => {
  const f = fixture(), personId = '12345678-1234-4234-8234-123456789eee';
  let allowed = false;
  const cloud = async (path, token, options) => {
    if (path.endsWith('/mentionable-person')) return { persons: [{ person_id: personId, invited: !allowed }] };
    return f.cloud(path, token, options);
  };
  const context = { ...f.context, cloud };
  const state = await readNativeDatabase({ ...context, databaseId: db });
  const revision = state.revision; state.doc.destroy();
  const args = { database_id: db, view_id: source, expected_revision: revision, idempotency_key: 'person-filter-1',
    operator: 'and', rules: [{ field_id: 'owner', condition: 'contains', value: JSON.stringify([personId]) }] };
  try {
    await assert.rejects(executeExtended('set_view_filters', args, context), e => e.code === 'PERMISSION_DENIED');
    allowed = true;
    await executeExtended('set_view_filters', args, context);
    const leaf = f.views.get(source).get('filters').get(0);
    assert.equal(leaf.get('ty'), 15); assert.equal(leaf.get('condition'), 0);
    assert.equal(leaf.get('content'), JSON.stringify([personId])); assert.equal(f.writes(), 1);
  } finally { f.doc.destroy(); }
});

test('stores relative date presets and validates the parameterized specification', async () => {
  const f = fixture();
  const state = await readNativeDatabase({ ...f.context, databaseId: db });
  const revision = state.revision; state.doc.destroy();
  const args = { database_id: db, view_id: source, expected_revision: revision, idempotency_key: 'relative-date-1',
    operator: 'and', rules: [{ field_id: 'date', condition: 'this_week' }, { field_id: 'date', condition: 'end_relative',
      value: '{"relative_direction":"past","relative_amount":2,"relative_unit":"month"}' }] };
  try {
    await assert.rejects(executeExtended('set_view_filters', { ...args, rules: [{ field_id: 'date', condition: 'relative',
      value: '{"relative_direction":"past","relative_amount":0,"relative_unit":"month"}' }] }, f.context), e => e.code === 'VALIDATION_ERROR');
    await executeExtended('set_view_filters', args, f.context);
    const nodes = f.views.get(source).get('filters').get(0).get('children');
    assert.equal(nodes.get(0).get('condition'), 19);
    assert.equal(nodes.get(1).get('condition'), 29);
    assert.equal(JSON.parse(nodes.get(1).get('content')).relative_unit, 'month');
    assert.equal(f.writes(), 1);
  } finally { f.doc.destroy(); }
});

test('stores absolute date filters in the editor format', async () => {
  const f = fixture();
  const state = await readNativeDatabase({ ...f.context, databaseId: db });
  const revision = state.revision; state.doc.destroy();
  const args = { database_id: db, view_id: source, expected_revision: revision, idempotency_key: 'date-filter-1',
    operator: 'and', rules: [{ field_id: 'date', condition: 'between', value: '{"start":1704067200,"end":1704240000}' },
      { field_id: 'date', condition: 'end_is_empty' }] };
  try {
    await assert.rejects(executeExtended('set_view_filters', { ...args, rules: [{ field_id: 'date', condition: 'between', value: '{"start":2,"end":1}' }] }, f.context), e => e.code === 'VALIDATION_ERROR');
    await executeExtended('set_view_filters', args, f.context);
    const nodes = f.views.get(source).get('filters').get(0).get('children');
    assert.equal(nodes.get(0).get('condition'), 5);
    assert.equal(nodes.get(0).get('content'), '{"start":1704067200,"end":1704240000}');
    assert.equal(nodes.get(1).get('condition'), 14);
    assert.equal(f.writes(), 1);
  } finally { f.doc.destroy(); }
});

test('validates access and membership before storing relation filters', async () => {
  const f = fixture(), rowId = '12345678-1234-4234-8234-123456789eee';
  const row = new Y.Doc(), data = new Y.Map(), cells = new Y.Map();
  row.getMap('data').set('data', data); data.set('id', rowId); data.set('database_id', target); data.set('cells', cells);
  let allowed = false;
  const cloud = async (path, token, options) => {
    if (path.includes('/collab/' + target + '/permission')) return { object_id: target, collab_type: 1, can_read: allowed };
    if (path.includes('/collab/' + rowId + '/permission')) return { object_id: rowId, collab_type: 4, can_read: true };
    if (path.includes('/collab/' + rowId + '?')) return { object_id: rowId, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(row)) };
    return f.cloud(path, token, options);
  };
  const context = { ...f.context, cloud };
  const state = await readNativeDatabase({ ...context, databaseId: db });
  const revision = state.revision; state.doc.destroy();
  const args = { database_id: db, view_id: source, expected_revision: revision, idempotency_key: 'relation-filter-1',
    operator: 'and', rules: [{ field_id: 'product', condition: 'contains', value: JSON.stringify([rowId]) }] };
  try {
    await assert.rejects(executeExtended('set_view_filters', args, context), e => e.code === 'PERMISSION_DENIED');
    assert.equal(f.writes(), 0);
    allowed = true;
    await executeExtended('set_view_filters', args, context);
    const leaf = f.views.get(source).get('filters').get(0);
    assert.equal(leaf.get('ty'), 10); assert.equal(leaf.get('condition'), 2);
    assert.equal(leaf.get('content'), JSON.stringify([rowId]));
    assert.equal(f.writes(), 1);
  } finally { row.destroy(); f.doc.destroy(); }
});

test('switches layouts with the editor settings and validates the selected field', async () => {
  const f = fixture();
  const revision = async () => {
    const state = await readNativeDatabase({ ...f.context, databaseId: db });
    try { return state.revision; } finally { state.doc.destroy(); }
  };
  const set = async (layout, field_id) => executeExtended('set_view_layout', {
    database_id: db, view_id: source, layout, ...(field_id ? { field_id } : {}),
    expected_revision: await revision(), idempotency_key: 'layout-test-1',
  }, f.context);
  try {
    await assert.rejects(set('calendar', 'status'), (e) => e.code === 'INVALID_FIELD_TYPE');
    await set('board', 'status');
    const view = f.views.get(source);
    assert.equal(view.get('layout'), 1);
    assert.equal(view.get('groups').get(0).get('field_id'), 'status');
    assert.equal(view.get('layout_settings').get('1').get('collapse_hidden_groups'), true);
    await set('calendar', 'date');
    assert.equal(view.get('layout'), 2);
    assert.equal(view.get('layout_settings').get('2').get('field_id'), 'date');
    await set('board', 'status');
    await set('grid');
    assert.equal(view.get('layout'), 0);
    assert.equal(view.get('groups').length, 0);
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

test('creates and copies native list, gallery and timeline settings without overwriting preferences', async () => {
  const f = fixture();
  const revision = async () => {
    const state = await readNativeDatabase({ ...f.context, databaseId: db });
    try { return state.revision; } finally { state.doc.destroy(); }
  };
  const set = async (layout, field_id) => executeExtended('set_view_layout', {
    database_id: db, view_id: source, layout, ...(field_id ? { field_id } : {}),
    expected_revision: await revision(), idempotency_key: 'layout-extended-1',
  }, f.context);
  try {
    await assert.rejects(set('timeline'), (e) => e.code === 'VALIDATION_ERROR');
    await assert.rejects(set('gallery', 'date'), (e) => e.code === 'VALIDATION_ERROR');
    await assert.rejects(set('timeline', 'status'), (e) => e.code === 'INVALID_FIELD_TYPE');
    assert.equal(f.writes(), 0);
    await set('board', 'status');
    await set('list');
    const view = f.views.get(source);
    assert.equal(view.get('groups').length, 0);
    const list = view.get('layout_settings').get('4');
    assert.equal(list.get('show_field_names'), true);
    list.set('show_cover', false);
    await set('gallery');
    assert.equal(view.get('layout_settings').get('5').get('card_size'), 1);
    await set('list');
    assert.equal(list.get('show_cover'), false);
    await set('timeline', 'date');
    const timeline = view.get('layout_settings').get('8');
    assert.equal(timeline.get('field_id'), 'date');
    assert.equal(timeline.get('layout_ty'), 4);
    const copy = await executeExtended('duplicate_database_view', {
      database_id: db, view_id: source, name: 'نسخه خط زمان', expected_revision: await revision(),
      idempotency_key: 'copy-timeline-1',
    }, f.context);
    assert.equal(copy.view_id, target);
    assert.equal(f.views.get(target).get('layout'), 8);
    assert.equal(f.views.get(target).get('layout_settings').get('8').get('field_id'), 'date');
    assert.equal(f.views.get(target).get('layout_settings').get('4').get('show_cover'), false);
  } finally { f.doc.destroy(); }
});

test('creates a gallery using a native grid conversion and validates timeline before creating', async () => {
  const f = fixture();
  try {
    await assert.rejects(executeExtended('create_database_view', {
      view_id: source, name: 'خط زمان', layout: 'timeline', field_id: 'status', idempotency_key: 'create-time-1',
    }, f.context), (e) => e.code === 'INVALID_FIELD_TYPE');
    assert.equal(f.writes(), 0);
    const created = await executeExtended('create_database_view', {
      view_id: source, name: 'گالری', layout: 'gallery', idempotency_key: 'create-gallery-1',
    }, f.context);
    assert.equal(created.view_id, target);
    assert.equal(f.views.get(target).get('layout'), 5);
    assert.equal(f.views.get(target).get('layout_settings').get('5').get('show_cover'), true);
  } finally { f.doc.destroy(); }
});

test('creates and copies native feeds with primary visibility and creation-time sorting', async () => {
  const f = fixture();
  const fields = f.doc.getMap('data').get('database').get('fields');
  fields.get('status').set('is_primary', true);
  const created = new Y.Map(); created.set('id', 'created'); created.set('ty', 9); fields.set('created', created);
  const revision = async () => {
    const state = await readNativeDatabase({ ...f.context, databaseId: db });
    try { return state.revision; } finally { state.doc.destroy(); }
  };
  try {
    const result = await executeExtended('create_database_view', {
      view_id: source, name: 'خوراک', layout: 'feed', idempotency_key: 'create-feed-001',
    }, f.context);
    assert.equal(result.view_id, target);
    const feed = f.views.get(target);
    assert.equal(feed.get('layout'), 6);
    assert.equal(feed.get('field_settings').get('status').get('visibility'), 0);
    assert.equal(feed.get('field_settings').get('date').get('visibility'), 2);
    assert.equal(feed.get('sorts').get(0).get('field_id'), 'created');
    assert.equal(feed.get('sorts').get(0).get('condition'), 1);
    await executeExtended('set_view_layout', { database_id: db, view_id: source, layout: 'feed',
      expected_revision: await revision(), idempotency_key: 'set-feed-001' }, f.context);
    assert.equal(f.views.get(source).get('layout'), 6);
  } finally { f.doc.destroy(); }
  const g = fixture();
  try {
    const state = await readNativeDatabase({ ...g.context, databaseId: db });
    const revision = state.revision; state.doc.destroy();
    await executeExtended('set_view_layout', { database_id: db, view_id: source, layout: 'feed',
      expected_revision: revision, idempotency_key: 'set-feed-002' }, g.context);
    const current = await readNativeDatabase({ ...g.context, databaseId: db });
    const next = current.revision; current.doc.destroy();
    await executeExtended('duplicate_database_view', { database_id: db, view_id: source, name: 'کپی خوراک',
      expected_revision: next, idempotency_key: 'copy-feed-001' }, g.context);
    assert.equal(g.views.get(target).get('layout'), 6);
  } finally { g.doc.destroy(); }
});
