import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { inspectDatabaseIntegrity, restoreDatabaseView } from './database-integrity.js';
import { mutateNativeDatabase, readNativeDatabase } from './native-database.js';
import { parseSimpleMarkdown, appendNativeBlocks, readNativeRichText } from './native-document.js';
import { describeRowFields, markNativeSubtable, validateRowLayout, projectSubtableRows } from './row-details.js';
import { executeExtended } from './workspace-tools.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const db = '12345678-1234-4234-8234-123456789aaa';
const view = '12345678-1234-4234-8234-123456789bbb';
const other = '12345678-1234-4234-8234-123456789ccc';
const base = '/api/workspace/' + ws;

function fixture() {
  const doc = new Y.Doc(), database = new Y.Map(), fields = new Y.Map(), views = new Y.Map();
  doc.getMap('data').set('database', database);
  database.set('id', db); database.set('fields', fields); database.set('views', views);
  const metas = new Y.Map(); database.set('metas', metas); metas.set('iid', view);
  for (const [id, ty] of [['title', 0], ['rel', 10]]) {
    const f = new Y.Map(), types = new Y.Map(), options = new Y.Map();
    fields.set(id, f); f.set('id', id); f.set('name', id); f.set('ty', ty);
    f.set('type_option', types); types.set(String(ty), options);
    if (ty === 10) options.set('database_id', db);
  }
  for (const id of [view, other]) {
    const v = new Y.Map(); views.set(id, v);
    for (const [key, val] of Object.entries({ id, database_id: db, layout: 0 })) v.set(key, val);
    v.set('field_orders', new Y.Array()); v.set('field_settings', new Y.Map()); v.set('row_orders', new Y.Array());
  }
  let writes = 0, trashed = true, extra = {};
  const cloud = async (path, token, options = {}) => {
    const url = new URL(path, 'http://cloud'), p = url.pathname;
    if (p === '/api/workspace') return [{ workspace_id: ws, role: 'Owner' }];
    if (p.endsWith('/permission')) return { object_id: db, collab_type: 1, governing_view_id: view, can_read: true, can_write: true };
    if (p.endsWith('/folder')) return { view_id: url.searchParams.get('root_view_id'), access_level: 50 };
    if (p === base + '/trash') return { views: trashed ? [{ view_id: other }] : [] };
    if (p.endsWith('/restore-from-trash')) { trashed = false; writes++; return null; }
    if (p.endsWith('/update-extra-if-unchanged')) {
      assert.deepEqual(options.body.expected_extra, extra); extra = options.body.extra; writes++; return null;
    }
    if (p.startsWith(base + '/page-view/')) {
      const id = p.split('/').at(-1);
      if (id === other && trashed) { const error = Error('not found'); error.upstreamStatus = 404; throw error; }
      return { view: { view_id: id, extra } };
    }
    if (p.endsWith('/web-update')) { writes++; Y.applyUpdate(doc, Uint8Array.from(options.body.doc_state)); return null; }
    if (p.includes('/collab/')) return { object_id: db, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(doc)) };
    throw Error('Unexpected request ' + p);
  };
  const store = { update: async (fn) => { store.state ??= {}; return fn(store.state); }, read: async (fn) => fn(store.state ?? {}) };
  const native = { cloud, token: 'test', workspaceId: ws, databaseId: db, store, userId: 'user' };
  return { doc, database, cloud, native, store, context: { cloud, token: 'test', workspaceId: ws, userId: 'user', store },
    writes: () => writes };
}

async function revision(native) {
  const state = await readNativeDatabase(native);
  try { return state.revision; } finally { state.doc.destroy(); }
}

test('preserves existing views and restores only a verified trashed view', async (t) => {
  const f = fixture(); t.after(() => f.doc.destroy());
  const before = await revision(f.native);
  await assert.rejects(mutateNativeDatabase(f.native, before, (s) => s.database.get('views').delete(view)),
    (e) => e.code === 'VERSION_CONFLICT');
  assert.equal(f.writes(), 0);
  const report = await inspectDatabaseIntegrity(f.native);
  assert.equal(report.governing_view_id, view);
  assert.equal(report.views.find((v) => v.view_id === other).folder_state, 'missing_or_inaccessible');
  await assert.rejects(restoreDatabaseView(f.native, { view_id: other, expected_revision: before, confirm: false }),
    (e) => e.code === 'VALIDATION_ERROR');
  await assert.rejects(restoreDatabaseView(f.native, { view_id: view, expected_revision: before, confirm: true }),
    (e) => e.code === 'RESOURCE_NOT_FOUND');
  await restoreDatabaseView(f.native, { view_id: other, expected_revision: before, confirm: true, idempotency_key: 'restore-1' });
  assert.equal(f.writes(), 1);
  assert.equal(f.database.get('views').size, 2);
});

test('marks a real relation and persists shared row page tabs with revision checks', async (t) => {
  const f = fixture(); t.after(() => f.doc.destroy());
  const rev = await revision(f.native);
  await executeExtended('create_subtable_field', { database_id: db, relation_field_id: 'rel',
    expected_revision: rev, idempotency_key: 'mark-subtable-1' }, f.context);
  const state = await readNativeDatabase(f.native);
  try { assert.equal(describeRowFields(state).find((f) => f.id === 'rel').subtable, true); }
  finally { state.doc.destroy(); }
  const layout = await executeExtended('get_row_detail_layout', { database_id: db }, f.context);
  const next = await executeExtended('set_row_detail_tabs', { database_id: db, expected_revision: layout.revision,
    groups: [{ id: 'tab', name: 'اطلاعات', fields: [] }], linked_databases: ['rel'], idempotency_key: 'tabs-update-1' }, f.context);
  assert.equal(next.layout.structure, 'tabbed');
  assert.deepEqual((await executeExtended('get_row_detail_layout', { database_id: db }, f.context)).layout, next.layout);
  await assert.rejects(executeExtended('set_row_detail_width', { database_id: db, width: 'full',
    expected_revision: layout.revision, idempotency_key: 'tabs-stale-1' }, f.context), (e) => e.code === 'VERSION_CONFLICT');
});

test('rejects duplicate layout fields and invalid subtable references', () => {
  const layout = { version: 1, structure: 'tabbed', pinned: ['rel'], details: ['rel'], groups: [],
    linked_databases: [], discussions: true, full_width: false };
  assert.throws(() => validateRowLayout(layout, [{ id: 'rel', type: 10, subtable: true }]),
    (e) => e.code === 'VALIDATION_ERROR');
  assert.throws(() => validateRowLayout({ ...layout, pinned: [], details: [], linked_databases: ['missing'] }, []),
    (e) => e.code === 'VALIDATION_ERROR');
});

test('maps formatted Markdown into native text and rejects unsafe links', () => {
  const doc = new Y.Doc(), blocks = doc.getMap('blocks'), children = doc.getMap('children'),
    texts = doc.getMap('texts'), root = new Y.Array();
  children.set('root', root);
  const state = { doc, blocks, children, texts, rootId: 'root', rootChildren: root };
  const rootBlock = new Y.Map(); blocks.set('root', rootBlock); rootBlock.set('children', 'root'); rootBlock.set('ty', 'page');
  try {
    const ids = appendNativeBlocks(state, parseSimpleMarkdown('# عنوان\n\nمتن **مهم** و [پیوند](https://example.com)', { inline: true }));
    assert.deepEqual(readNativeRichText(state, ids[1]).filter((r) => r.attributes?.bold).map((r) => r.text), ['مهم']);
    assert.deepEqual(readNativeRichText(state, ids[1]).filter((r) => r.attributes?.href).map((r) => r.attributes.href), ['https://example.com']);
    assert.throws(() => parseSimpleMarkdown('[پیوند](javascript:alert)', { inline: true }), (e) => e.code === 'VALIDATION_ERROR');
  } finally { doc.destroy(); }
});

test('operation status is restricted to the current user and workspace', async (t) => {
  const f = fixture(); t.after(() => f.doc.destroy());
  const id = 'a'.repeat(64);
  f.store.state = { operations: { [id]: { userId: 'user', workspaceId: ws, name: 'create_database_row', status: 'unknown', started: 1 } } };
  assert.equal((await executeExtended('get_operation_status', { operation_id: id }, f.context)).status, 'unknown');
  assert.equal((await executeExtended('list_failed_operations', {}, f.context)).operations.length, 1);
  await assert.rejects(executeExtended('get_operation_status', { operation_id: id }, { ...f.context, userId: 'other' }),
    (e) => e.code === 'RESOURCE_NOT_FOUND');
});

test('registers subtable operations and shares validated view settings with the web', async (t) => {
  const f = fixture(); t.after(() => f.doc.destroy());
  const fields = f.database.get('fields');
  fields.get('title').set('is_primary', true);
  const price = new Y.Map();
  for (const [k, v] of Object.entries({ id: 'price', name: 'قیمت', ty: 1, is_primary: false })) price.set(k, v);
  price.set('type_option', new Y.Map());
  fields.set('price', price);
  f.database.get('views').get(view).get('field_orders').push([{ id: 'title' }, { id: 'price' }]);
  // Older web views may not have a field-settings map until the first edit.
  f.database.get('views').get(view).delete('field_settings');
  const initial = await revision(f.native);
  await executeExtended('create_database_field', { database_id: db, name: 'تسک‌ها', type: 'subtable',
    relation_field_id: 'rel', expected_revision: initial, idempotency_key: 'subtable-alias-1' }, f.context);
  let current = await revision(f.native);
  let result = await executeExtended('set_subtable_columns', { database_id: db, view_id: view, field_id: 'rel',
    columns: ['title', 'price'], expected_revision: current, idempotency_key: 'columns-1' }, f.context);
  assert.ok(f.database.get('views').get(view).get('field_settings') instanceof Y.Map);
  current = result.revision;
  result = await executeExtended('set_subtable_filters', { database_id: db, view_id: view, field_id: 'rel',
    filters: { range: { id: 'price', minimum: 10, maximum: null, emptyOnly: false } },
    expected_revision: current, idempotency_key: 'filters-1' }, f.context);
  current = result.revision;
  result = await executeExtended('set_subtable_sorts', { database_id: db, view_id: view, field_id: 'rel',
    sorts: [{ id: 'price', direction: 'descending' }], expected_revision: current, idempotency_key: 'sorts-001' }, f.context);
  const read = await executeExtended('get_subtable_field', { database_id: db, view_id: view, field_id: 'rel' }, f.context);
  assert.deepEqual(read.settings, result.settings);
  assert.equal(read.settings.sort.direction, 'descending');
  const stored = JSON.parse(f.database.get('views').get(view).get('field_settings').get('rel')
    .get('hambaftRelatedSubtableViewSettingsV1'));
  assert.deepEqual(stored, result.settings);
  await assert.rejects(executeExtended('set_subtable_columns', { database_id: db, view_id: view, field_id: 'rel',
    columns: ['missing'], expected_revision: result.revision, idempotency_key: 'columns-invalid' }, f.context),
    (e) => e.code === 'VALIDATION_ERROR');
  await assert.rejects(executeExtended('set_subtable_sorts', { database_id: db, view_id: view, field_id: 'rel',
    sorts: [], expected_revision: initial, idempotency_key: 'sorts-stale' }, f.context), (e) => e.code === 'VERSION_CONFLICT');
});

test('projects numeric filters and sorts without modifying source cells', () => {
  const doc = new Y.Doc(), root = doc.getMap('rows');
  const entries = [3, 12, 8, 20].map((value, i) => {
    const cells = new Y.Map(), cell = new Y.Map();
    cell.set('field_type', 1); cell.set('data', String(value)); cells.set('price', cell);
    root.set(String(i), cells);
    return { row: { id: String(i) }, cells };
  });
  try {
    assert.deepEqual(projectSubtableRows(entries, [{ id: 'price', type: 1 }], {
      range: { id: 'price', minimum: 8, maximum: 15, emptyOnly: false },
      sort: { id: 'price', direction: 'descending' },
    }).map((r) => r.id), ['1', '2']);
    assert.equal(root.get('0').get('price').get('data'), '3');
  } finally { doc.destroy(); }
});

test('advertises subtable tools in capabilities and management profiles', async (t) => {
  const { MANAGEMENT_TOOLS } = await import('./tool-profiles.js');
  const f = fixture(); t.after(() => f.doc.destroy());
  const capabilities = await executeExtended('get_capabilities', {}, f.context);
  for (const name of ['create_subtable_field', 'get_subtable_field', 'update_subtable_field',
    'set_subtable_columns', 'set_subtable_filters', 'set_subtable_sorts', 'query_subtable_rows',
    'create_subtable_row', 'update_subtable_row', 'unlink_subtable_row', 'get_row_detail_layout',
    'set_row_detail_layout', 'repair_self_relation']) {
    assert.ok(capabilities.tools.some((tool) => tool.name === name), name);
    assert.ok(MANAGEMENT_TOOLS.includes(name), name);
  }
});


test('lists accessible related subtables with saved view settings', async (t) => {
  const f = fixture(); t.after(() => f.doc.destroy());
  const rev = await revision(f.native);
  await executeExtended('create_subtable_field', { database_id: db, relation_field_id: 'rel',
    expected_revision: rev, idempotency_key: 'list-subtable-setup' }, f.context);
  const result = await executeExtended('list_subtables', { database_id: db, view_id: view }, f.context);
  assert.deepEqual(result.subtables, [{ field_id: 'rel', name: 'rel', target_database_id: db, mode: 'related', settings: { version: 1 } }]);
  await assert.rejects(executeExtended('list_subtables', { database_id: db, view_id: '12345678-1234-4234-8234-123456789ddd' }, f.context),
    (error) => error.code === 'VALIDATION_ERROR');
});


test('identifies independent child tables and rejects writes without a server ownership contract', async (t) => {
  const f = fixture(); t.after(() => f.doc.destroy());
  const field = f.database.get('fields').get('rel');
  field.set('hambaftRelatedSubtableV1', db);
  field.set('hambaftRelatedSubtableIndependentV1', 'v1');
  const result = await executeExtended('list_subtables', { database_id: db }, f.context);
  assert.equal(result.subtables[0].mode, 'child');
  await assert.rejects(executeExtended('link_subtable_row', { database_id: db, row_id: view, field_id: 'rel',
    target_row_id: other, expected_revision: 'a'.repeat(64), idempotency_key: 'child-test-1' }, f.context),
    (error) => error.code === 'UNSUPPORTED_CAPABILITY');
  assert.equal(f.writes(), 0);
});


test('hides and restores a subtable without deleting its relation or data', async (t) => {
  const f = fixture(); t.after(() => f.doc.destroy());
  const field = f.database.get('fields').get('rel');
  field.set('hambaftRelatedSubtableV1', db);
  const before = await revision(f.native);
  const hidden = await executeExtended('delete_subtable', { database_id: db, field_id: 'rel',
    expected_revision: before, idempotency_key: 'hide-subtable-01' }, f.context);
  assert.equal(hidden.visible, false);
  assert.equal(field.get('hambaftRelatedSubtableV1'), undefined);
  assert.equal(field.get('type_option').get('10').get('database_id'), db);
  await assert.rejects(executeExtended('set_subtable_visibility', { database_id: db, field_id: 'rel', visible: true,
    expected_revision: before, idempotency_key: 'stale-subtable-01' }, f.context), (error) => error.code === 'VERSION_CONFLICT');
  const restored = await executeExtended('set_subtable_visibility', { database_id: db, field_id: 'rel', visible: true,
    expected_revision: hidden.revision, idempotency_key: 'show-subtable-01' }, f.context);
  assert.equal(restored.visible, true);
  assert.equal(field.get('hambaftRelatedSubtableV1'), db);
});


test('reorders only the existing subtable list and detects stale layout revisions', async (t) => {
  const f = fixture(); t.after(() => f.doc.destroy());
  const rel = f.database.get('fields').get('rel'); rel.set('hambaftRelatedSubtableV1', db);
  const layout = await executeExtended('get_row_detail_layout', { database_id: db }, f.context);
  const saved = await executeExtended('set_row_detail_tabs', { database_id: db, expected_revision: layout.revision,
    groups: [], linked_databases: ['rel'], idempotency_key: 'reorder-setup-1' }, f.context);
  await assert.rejects(executeExtended('reorder_subtables', { database_id: db, field_ids: [],
    expected_revision: saved.revision, idempotency_key: 'reorder-missing-1' }, f.context), (e) => e.code === 'VALIDATION_ERROR');
  await assert.rejects(executeExtended('reorder_subtables', { database_id: db, field_ids: ['rel'],
    expected_revision: layout.revision, idempotency_key: 'reorder-stale-1' }, f.context), (e) => e.code === 'VERSION_CONFLICT');
  const result = await executeExtended('reorder_subtables', { database_id: db, field_ids: ['rel'],
    expected_revision: saved.revision, idempotency_key: 'reorder-valid-1' }, f.context);
  assert.deepEqual(result.layout.linked_databases, ['rel']);
});

test('marks an existing valid hierarchical relation without creating a duplicate', async (t) => {
  const f = fixture(); t.after(() => f.doc.destroy());
  const fields = f.database.get('fields'), forward = fields.get('rel');
  const options = forward.get('type_option').get('10');
  options.set('is_two_way', true); options.set('reciprocal_field_id', 'reverse'); options.set('hambaft_hierarchy_role', 'parent');
  const reverse = new Y.Map(), types = new Y.Map(), reverseOptions = new Y.Map();
  fields.set('reverse', reverse); reverse.set('id', 'reverse'); reverse.set('name', 'فرزندان'); reverse.set('ty', 10);
  reverse.set('type_option', types); types.set('10', reverseOptions);
  reverseOptions.set('database_id', db); reverseOptions.set('is_two_way', true);
  reverseOptions.set('reciprocal_field_id', 'rel'); reverseOptions.set('hambaft_hierarchy_role', 'children');
  const before = await revision(f.native);
  const marked = await executeExtended('set_subtable_relation', { database_id: db, relation_field_id: 'rel',
    target_database_id: db, hierarchical: true, expected_revision: before, idempotency_key: 'hierarchy-existing-1' }, f.context);
  assert.equal(marked.field_id, 'rel');
  assert.equal(fields.size, 3);
  assert.equal(forward.get('hambaftRelatedSubtableV1'), db);
  assert.equal(options.get('reciprocal_field_id'), 'reverse');
});

test('rejects a malformed hierarchy instead of inventing or linking a reciprocal field', async (t) => {
  const f = fixture(); t.after(() => f.doc.destroy());
  const before = await revision(f.native);
  await assert.rejects(executeExtended('set_subtable_relation', { database_id: db, relation_field_id: 'rel',
    target_database_id: db, hierarchical: true, expected_revision: before, idempotency_key: 'hierarchy-invalid-01' }, f.context),
    (error) => error.code === 'VALIDATION_ERROR');
  assert.equal(f.writes(), 0);
  assert.equal(f.database.get('fields').size, 2);
});
