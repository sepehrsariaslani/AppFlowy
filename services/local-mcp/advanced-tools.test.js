import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { validateFormula } from './formula-validator.js';
import { describeNativeFields, describeNativeView, mergeNativeFieldDescriptors, readNativeDatabase } from './native-database.js';
import { readNativeRow, readNativeGroupIds, readNativeRelationIds } from './native-row.js';
import { appendNativeBlocks } from './native-document.js';
import { calculateGoalProgress, checkEmptyDatabaseFieldType, executeExtended, runAudited, validateSchema } from './workspace-tools.js';
import { managedFieldOperations } from '../agents/worker-managed-fields.js';
import {
  applyManagedFieldConversion, prepareManagedFieldConversion, prepareManagedFieldConversionRestore,
  restoreManagedFieldConversion,
  inspectManagedFieldDataRestore, prepareManagedFieldDataRemoval, prepareManagedFieldDataRestore,
  removeManagedFieldData, restoreManagedFieldData,
} from './native-managed-field-data.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const db = '12345678-1234-4234-8234-123456789aaa';
const target = '12345678-1234-4234-8234-123456789bbb';
const view = '12345678-1234-4234-8234-123456789ccc';
const dashboard = '12345678-1234-4234-8234-123456789ddd';
const parent = '12345678-1234-4234-8234-123456789eee';
const base = '/api/workspace/' + ws;
function fixture() {
  const docs = new Map();
  const rowDocs = new Map();
  function database(id, viewId) {
    const doc = new Y.Doc();
    const data = new Y.Map();
    doc.getMap('data').set('database', data);
    data.set('id', id);
    data.set('fields', new Y.Map());
    data.set('views', new Y.Map());
    function field(fid, name, type) {
      const field = new Y.Map();
      data.get('fields').set(fid, field);
      field.set('id', fid); field.set('name', name); field.set('ty', type);
      field.set('type_option', new Y.Map());
    }
    function addView(vid) {
      const v = new Y.Map();
      data.get('views').set(vid, v);
      for (const [k, value] of Object.entries({ id: vid, database_id: id, name: 'جدول', layout: 0 })) v.set(k, value);
      v.set('field_orders', new Y.Array()); v.set('field_settings', new Y.Map());
      v.set('sorts', new Y.Array()); v.set('row_orders', new Y.Array());
    }
    field('price', 'قیمت', 1); field('title', 'نام', 0); addView(viewId);
    docs.set(id, { doc, data, addView });
  }
  database(db, view); database(target, parent);
  let writes = 0;
  let locked = false;
  const cloud = async (path, token, options = {}) => {
    const url = new URL(path, 'http://cloud');
    const p = url.pathname;
    if (p === '/api/workspace') return [{ workspace_id: ws, role: 'Owner' }];
    if (p.endsWith('/permission')) return { object_id: p.split('/').at(-2), collab_type: Number(url.searchParams.get('collab_type')),
      governing_view_id: view, can_read: true, can_write: true };
    if (p.endsWith('/folder')) return { view_id: url.searchParams.get('root_view_id'), access_level: 50, is_locked: locked };
    if (p === base + '/database') return [{ id: db, views: [{ view_id: view }, { view_id: dashboard }] }];
    const rowList = p.match(/\/database\/([^/]+)\/row$/);
    if (rowList && !options.method) return [...rowDocs.entries()].filter(([, doc]) =>
      doc.getMap('data').get('data').get('database_id') === rowList[1]).map(([id]) => ({ id }));
    if (p === '/api/user/profile') return { uuid: 'test', uid_string: '123' };
    if (p.endsWith('/database-view') && options.method === 'POST') {
      docs.get(db).addView(dashboard); writes++;
      return { database_id: db, view_id: dashboard };
    }
    if (p.endsWith('/update-name') && options.method === 'POST') { writes++; return null; }
    if (p.includes('/page-view/')) return { view: { view_id: p.split('/').at(-1), parent_view_id: parent, name: 'جدول' } };
    const match = p.match(/\/collab\/([^/]+)(\/web-update)?$/);
    if (match) {
      if (url.searchParams.get('collab_type') === '4' || match[2] && options.body?.collab_type === 4) {
        const doc = rowDocs.get(match[1]);
        if (!doc) throw Error('unknown row');
        if (match[2]) { Y.applyUpdate(doc, Uint8Array.from(options.body.doc_state)); writes++; return null; }
        return { object_id: match[1], version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(doc)) };
      }
      const entry = docs.get(match[1]);
      if (!entry) throw Error('unknown database');
      if (match[2]) { Y.applyUpdate(entry.doc, Uint8Array.from(options.body.doc_state)); writes++; return null; }
      return { object_id: match[1], version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(entry.doc)) };
    }
    if (p.endsWith('/fields')) return [{ id: 'price', name: 'قیمت', field_type: 'Number' }, { id: 'title', name: 'نام', field_type: 'RichText' }];
    throw Error('unexpected path: ' + p);
  };
  function addRow(id, title, price, databaseId = db) {
    const doc = new Y.Doc(), row = new Y.Map(), cells = new Y.Map();
    doc.getMap('data').set('data', row);
    row.set('id', id); row.set('database_id', databaseId); row.set('cells', cells);
    for (const [fieldId, type, value] of [['title', 0, title], ['price', 1, price]]) {
      const cell = new Y.Map(); cell.set('field_type', type); cell.set('data', value); cells.set(fieldId, cell);
    }
    rowDocs.set(id, doc);
    for (const v of docs.get(databaseId).data.get('views').values()) v.get('row_orders').push([{ id }]);
  }
  return { docs, rowDocs, cloud, addRow, writes: () => writes, lock: () => { locked = true; },
    context: { cloud, token: 'test', workspaceId: ws, userId: 'test', scope: 'read write delete admin' },
    close: () => { for (const { doc } of docs.values()) doc.destroy(); for (const doc of rowDocs.values()) doc.destroy(); } };
}

test('creates web attribution fields and reads row metadata without writable cells', async (t) => {
  const f = fixture(); t.after(f.close);
  f.addRow(target, 'کالا', '12');
  const row = f.rowDocs.get(target).getMap('data').get('data');
  row.set('created_by', '123'); row.set('last_edited_by', '456');
  const native = { cloud: f.cloud, token: 'test', workspaceId: ws, databaseId: db };
  const state = await readNativeDatabase(native);
  const revision = state.revision; state.doc.destroy();
  const created = await executeExtended('create_database_field', { database_id: db, name: 'سازنده', type: 'created_by',
    expected_revision: revision, idempotency_key: 'attribution-create-1' }, f.context);
  const edited = await executeExtended('create_database_field', { database_id: db, name: 'ویرایشگر', type: 'last_edited_by',
    idempotency_key: 'attribution-create-2' }, f.context);
  const current = await readNativeDatabase(native);
  try {
    const fields = mergeNativeFieldDescriptors([], current);
    assert.equal(fields.find(f => f.id === created.field_id).field_type, 'CreatedBy');
    assert.equal(fields.find(f => f.id === edited.field_id).field_type, 'LastEditedBy');
  } finally { current.doc.destroy(); }
  for (const [fieldId, uid] of [[created.field_id, '123'], [edited.field_id, '456']]) {
    const value = await executeExtended('get_computed_field_value', { database_id: db, row_id: target, field_id: fieldId }, f.context);
    assert.deepEqual(value.value, { type: 'person', uid });
  }
  await assert.rejects(executeExtended('create_database_field', { database_id: db, name: 'قدیمی', type: 'created_by',
    expected_revision: revision, idempotency_key: 'attribution-stale-1' }, f.context), e => e.code === 'VERSION_CONFLICT');
});

test('stores text rollup display modes and rejects unsupported list targets', async (t) => {
  const f = fixture(); t.after(f.close);
  const native = { cloud: f.cloud, token: 'test', workspaceId: ws, databaseId: db };
  const revision = async () => { const s = await readNativeDatabase(native); try { return s.revision; } finally { s.doc.destroy(); } };
  const relation = await executeExtended('create_relation_field', { database_id: db, name: 'رابطه', target_database_id: target,
    expected_revision: await revision(), idempotency_key: 'list-relation-1' }, f.context);
  const args = { database_id: db, name: 'فهرست', relation_field_id: relation.field_id, target_field_id: 'title',
    calculation: 'count', show_as: 'unique_list', expected_revision: await revision(), idempotency_key: 'list-rollup-1' };
  const created = await executeExtended('create_rollup_field', args, f.context);
  const current = await readNativeDatabase(native);
  try { assert.equal(describeNativeFields(current).find(f => f.id === created.field_id).options.show_as, 2); }
  finally { current.doc.destroy(); }
  await assert.rejects(executeExtended('create_rollup_field', { ...args, name: 'نامعتبر', target_field_id: 'price',
    expected_revision: await revision() }, f.context), e => e.code === 'UNSUPPORTED_CAPABILITY');
});

test('validates and stores select rollup conditions in the web format', async (t) => {
  const f = fixture(); t.after(f.close);
  const targetFields = f.docs.get(target).data.get('fields');
  const field = new Y.Map(), options = new Y.Map(), select = new Y.Map();
  targetFields.set('status', field);
  for (const [key, value] of Object.entries({ id: 'status', name: 'وضعیت', ty: 3, type_option: options })) field.set(key, value);
  options.set('3', select);
  select.set('content', JSON.stringify({ options: [{ id: 'a', name: 'باز' }, { id: 'b', name: 'بسته' }] }));
  const native = { cloud: f.cloud, token: 'test', workspaceId: ws, databaseId: db };
  const revision = async () => { const s = await readNativeDatabase(native); try { return s.revision; } finally { s.doc.destroy(); } };
  const relation = await executeExtended('create_relation_field', { database_id: db, name: 'رابطه', target_database_id: target,
    expected_revision: await revision(), idempotency_key: 'select-relation-1' }, f.context);
  const args = { database_id: db, name: 'شمار', relation_field_id: relation.field_id, target_field_id: 'status',
    calculation: 'count_value', condition_option_ids: ['a', 'b'], expected_revision: await revision(), idempotency_key: 'select-rollup-1' };
  const created = await executeExtended('create_rollup_field', args, f.context);
  const state = await readNativeDatabase(native);
  try { assert.equal(describeNativeFields(state).find((f) => f.id === created.field_id).options.condition_value, '["a","b"]'); }
  finally { state.doc.destroy(); }
  await assert.rejects(executeExtended('create_rollup_field', { ...args, name: 'نامعتبر', condition_option_ids: ['missing'],
    expected_revision: await revision(), idempotency_key: 'select-rollup-2' }, f.context), (e) => e.code === 'VALIDATION_ERROR');
});

test('registers only already-published templates with explicit confirmation', async (t) => {
  const f = fixture(); t.after(f.close);
  const writes = [];
  let published = true;
  const cloud = async (path, token, options = {}) => {
    if (path === '/api/workspace/v1/published-info/' + view) {
      return { view_id: view, namespace: 'team', publish_name: 'project', duplicate_enabled: published };
    }
    if (path === '/api/template-center/template' && options.method === 'POST') {
      writes.push(options.body); return { view_id: view };
    }
    if (path.startsWith('/api/template-center/template')) return { templates: [{ view_id: view }] };
    if (path === '/api/template-center/category') return { categories: [{ id: parent }] };
    if (path === '/api/template-center/creator') return { creators: [{ id: target }] };
    return f.cloud(path, token, options);
  };
  const context = { ...f.context, cloud, origin: 'https://app.example.test' };
  const args = { page_id: view, name: 'پروژه', description: 'شرح', about: '', creator_id: target,
    category_ids: [parent], confirm_publish: true, idempotency_key: 'template-001' };
  assert.equal((await executeExtended('list_templates', {}, context)).length, 1);
  assert.equal((await executeExtended('list_template_categories', {}, context))[0].id, parent);
  assert.equal((await executeExtended('list_template_creators', {}, context))[0].id, target);
  await assert.rejects(executeExtended('create_template', { ...args, confirm_publish: false }, context), (e) => e.code === 'VALIDATION_ERROR');
  published = false;
  await assert.rejects(executeExtended('create_template', args, context), (e) => e.code === 'VALIDATION_ERROR');
  assert.equal(writes.length, 0);
  published = true;
  await executeExtended('create_template', args, context);
  assert.equal(writes[0].view_url, 'https://app.example.test/team/project');
});

test('trashes only a single-view database after a matching preview', async (t) => {
  const f = fixture(); t.after(f.close);
  const storage = {}, writes = [];
  let extraView = true;
  const cloud = async (path, token, options = {}) => {
    if (path === base + '/database') return [{ id: db, views: (extraView ? [view, dashboard] : [view]).map((view_id) => ({ view_id })) }];
    if (path.endsWith('/move-to-trash')) { writes.push(path); return null; }
    return f.cloud(path, token, options);
  };
  const context = { ...f.context, cloud, store: { update: async (fn) => fn(storage) } };
  const run = (name, args) => executeExtended(name, args, context);
  await assert.rejects(run('preview_changes', { operation: 'delete_database', database_id: db }), (e) => e.code === 'UNSUPPORTED_CAPABILITY');
  extraView = false;
  const preview = await run('preview_changes', { operation: 'delete_database', database_id: db });
  assert.equal(writes.length, 0);
  const result = await run('delete_database', { preview_id: preview.preview_id, confirm: true, idempotency_key: 'delete-db-001' });
  assert.equal(result.trashed, true);
  assert.equal(writes.length, 1);
});

test('discovers legacy linked views and moves them under the requested parent', async (t) => {
  const f = fixture(); t.after(f.close);
  let created = false;
  const moves = [];
  const cloud = async (path, token, options = {}) => {
    if (path === base + '/database') return [{ id: db, views: (created ? [view, dashboard] : [view]).map((view_id) => ({ view_id })) }];
    if (path.endsWith('/database-view')) { created = true; return null; }
    if (path.endsWith('/page-view/' + dashboard)) return { view: { view_id: dashboard, parent_view_id: parent, name: 'برد' } };
    if (path.endsWith('/move')) { moves.push(options.body); return null; }
    return f.cloud(path, token, options);
  };
  const result = await executeExtended('create_linked_database_view', { database_id: db, view_id: view,
    parent_id: target, name: 'برد', layout: 'board', idempotency_key: 'linked-view-001' }, { ...f.context, cloud });
  assert.equal(result.view_id, dashboard);
  assert.equal(moves[0].new_parent_view_id, target);
});

test('updates database view names with the same revision checks', async (t) => {
  const f = fixture(); t.after(f.close);
  const native = await readNativeDatabase({ ...f.context, databaseId: db });
  const revision = native.revision; native.doc.destroy();
  const args = { database_id: db, view_id: view, name: 'فاکتورها', expected_revision: revision, idempotency_key: 'rename-db-001' };
  await executeExtended('update_database', args, f.context);
  assert.equal(f.docs.get(db).data.get('views').get(view).get('name'), 'فاکتورها');
  await assert.rejects(executeExtended('update_database', args, f.context), (e) => e.code === 'VERSION_CONFLICT');
});

test('uses web formula syntax and type checking', () => {
  const fields = [{ id: 'price', name: 'قیمت', type: 1 }, { id: 'title', name: 'نام', type: 0 }];
  assert.equal(validateFormula('prop("price") * 2', fields), 'number');
  assert.equal(validateFormula('if(prop("price") > 0, "بله", "خیر")', fields), 'text');
  assert.throws(() => validateFormula('prop("missing") + 1', fields));
  assert.throws(() => validateFormula('prop("title") * 2', fields));
  assert.throws(() => validateFormula('unknown(1)', fields));
  assert.throws(() => validateFormula('prop(', fields));
});

test('creates native relation, rollup and formula fields with revision and permission checks', async (t) => {
  const f = fixture(); t.after(f.close);
  const native = { cloud: f.cloud, token: 'test', workspaceId: ws, databaseId: db };
  const revision = async () => { const s = await readNativeDatabase(native); try { return s.revision; } finally { s.doc.destroy(); } };
  const relation = await executeExtended('create_relation_field', { database_id: db, name: 'کالا',
    target_database_id: target, expected_revision: await revision(), idempotency_key: 'relation-001' }, f.context);
  const rollup = await executeExtended('create_rollup_field', { database_id: db, name: 'جمع',
    relation_field_id: relation.field_id, target_field_id: 'price', calculation: 'sum',
    expected_revision: await revision(), idempotency_key: 'rollup-001' }, f.context);
  const formulaArgs = { database_id: db, name: 'دو برابر', expression: 'prop("price") * 2',
    expected_revision: await revision(), idempotency_key: 'formula-001' };
  const formula = await executeExtended('create_formula_field', formulaArgs, f.context);
  const state = await readNativeDatabase(native);
  try {
    const fields = describeNativeFields(state);
    assert.equal(fields.find((x) => x.id === relation.field_id).options.database_id, target);
    assert.equal(fields.find((x) => x.id === rollup.field_id).options.relation_field_id, relation.field_id);
    assert.equal(fields.find((x) => x.id === rollup.field_id).options.calculation_type, 4);
    assert.equal(fields.find((x) => x.id === formula.field_id).options.expression, formulaArgs.expression);
    assert.equal(formula.result_type, 'number');
    assert.ok(state.database.get('views').get(view).get('field_orders').toArray().some((x) => x.id === formula.field_id));
  } finally { state.doc.destroy(); }
  await assert.rejects(executeExtended('create_formula_field', { ...formulaArgs, name: 'دیگر' }, f.context), (e) => e.code === 'VERSION_CONFLICT');
  await assert.rejects(executeExtended('create_formula_field', { ...formulaArgs, expected_revision: await revision(),
    expression: 'prop("title") * 2' }, f.context), (e) => e.code === 'VALIDATION_ERROR');
  await executeExtended('update_database_field', { database_id: db, field_id: formula.field_id,
    expression: 'prop("price") + 10', expected_revision: await revision(), idempotency_key: 'formula-002' }, f.context);
  await assert.rejects(executeExtended('update_database_field', { database_id: db, field_id: formula.field_id,
    expression: 'prop("' + formula.field_id + '") + 1', expected_revision: await revision(),
    idempotency_key: 'formula-003' }, f.context), (e) => e.code === 'VALIDATION_ERROR');
  await executeExtended('update_database_field', { database_id: db, field_id: rollup.field_id,
    rollup: { relation_field_id: relation.field_id, target_field_id: 'price', calculation: 'average' },
    expected_revision: await revision(), idempotency_key: 'rollup-002' }, f.context);
  const updated = await readNativeDatabase(native);
  try {
    const fields = describeNativeFields(updated);
    assert.equal(fields.find((f) => f.id === formula.field_id).options.expression, 'prop("price") + 10');
    assert.equal(fields.find((f) => f.id === rollup.field_id).options.calculation_type, 0);
  } finally { updated.doc.destroy(); }
  f.lock();
  await assert.rejects(executeExtended('create_relation_field', { database_id: db, name: 'قفل',
    target_database_id: target, expected_revision: await revision(), idempotency_key: 'relation-002' }, f.context),
  (e) => e.code === 'PERMISSION_DENIED');
});

test('validates cross-database computed dependencies before writing', async (t) => {
  const f = fixture(); t.after(f.close);
  const revision = async (databaseId) => {
    const state = await readNativeDatabase({ ...f.context, databaseId });
    try { return state.revision; } finally { state.doc.destroy(); }
  };
  const create = async (tool, database_id, values, key) => executeExtended(tool, { database_id, ...values,
    expected_revision: await revision(database_id), idempotency_key: key }, f.context);
  const forward = await create('create_relation_field', db, { name: 'مقصد', target_database_id: target }, 'graph-forward-1');
  const back = await create('create_relation_field', target, { name: 'مبدأ', target_database_id: db }, 'graph-back-1');
  const initial = await create('create_formula_field', db, { name: 'مقدار', expression: '1' }, 'graph-initial-1');
  const inner = await create('create_rollup_field', target, { name: 'جمع داخلی', relation_field_id: back.field_id,
    target_field_id: initial.field_id, calculation: 'sum' }, 'graph-inner-1');
  const formula = await create('create_formula_field', target, { name: 'فرمول مقصد',
    expression: `prop("${inner.field_id}") + 1` }, 'graph-formula-1');
  const outer = await create('create_rollup_field', db, { name: 'جمع بیرونی', relation_field_id: forward.field_id,
    target_field_id: formula.field_id, calculation: 'sum' }, 'graph-outer-1');
  const update = { database_id: db, field_id: initial.field_id, expression: `prop("${outer.field_id}")`,
    expected_revision: await revision(db), idempotency_key: 'graph-cycle-1' };
  const writes = f.writes();
  await assert.rejects(executeExtended('update_database_field', update, f.context), (e) => e.code === 'VALIDATION_ERROR');
  const restricted = { ...f.context, cloud: async (path, token, options) => {
    if (path.includes('/collab/' + target + '/permission')) return { object_id: target, collab_type: 1, can_read: false };
    return f.cloud(path, token, options);
  } };
  await assert.rejects(executeExtended('update_database_field', update, restricted), (e) => e.code === 'PERMISSION_DENIED');
  assert.equal(f.writes(), writes);
  assert.equal(f.docs.get(db).data.get('fields').get(initial.field_id).get('type_option').get('19').get('expression'), '1');
});

test('creates a dashboard with native widgets and renames a view', async (t) => {
  const f = fixture(); t.after(f.close);
  const native = { cloud: f.cloud, token: 'test', workspaceId: ws, databaseId: db };
  const created = await executeExtended('create_dashboard', { database_id: db, view_id: view,
    name: 'داشبورد', idempotency_key: 'dashboard-001' }, f.context);
  assert.equal(created.view_id, dashboard);
  const state = await readNativeDatabase(native);
  let revision;
  try {
    revision = state.revision;
    const described = describeNativeView(state, dashboard);
    assert.equal(described.layout, 9);
    assert.equal(described.layout_settings['9'].rows[0].widgets[0].view_id, view);
  } finally { state.doc.destroy(); }
  await executeExtended('update_database_view', { database_id: db, view_id: dashboard, name: 'نمای تازه',
    expected_revision: revision, idempotency_key: 'view-name-001' }, f.context);
  const updated = await readNativeDatabase(native);
  try { assert.equal(describeNativeView(updated, dashboard).name, 'نمای تازه'); }
  finally { updated.doc.destroy(); }
});

test('manages multi-source dashboard widgets and layout without editing source databases', async (t) => {
  const f = fixture(); t.after(f.close);
  const context = f.context;
  const run = (name, args) => executeExtended(name, args, context);
  const created = await run('create_dashboard', { database_id: db, view_id: view, name: 'نمای پروژه‌ها',
    widgets: [{ database_id: db, view_id: view }, { database_id: target, view_id: parent }],
    idempotency_key: 'multi-dashboard-001' });
  const baseArgs = { database_id: db, view_id: created.view_id };
  const snapshot = () => run('get_dashboard', baseArgs);
  let state = await snapshot();
  assert.equal(state.rows.length, 2);
  assert.equal(state.rows[1].widgets[0].database_id, target);
  const [first, second] = state.rows.map((r) => r.widgets[0].id);
  const layout = { ...baseArgs, expected_revision: state.revision, idempotency_key: 'layout-001',
    rows: [{ id: state.rows[0].id, height: 400, widgets: [{ id: first, width: 7 }, { id: second, width: 5 }] }] };
  await run('set_dashboard_layout', layout);
  state = await snapshot();
  assert.equal(state.rows.length, 1);
  assert.deepEqual(state.rows[0].widgets.map((w) => w.width), [7, 5]);
  await assert.rejects(run('set_dashboard_layout', { ...layout, expected_revision: state.revision,
    rows: [{ height: 400, widgets: [{ id: first, width: 12 }] }] }), (e) => e.code === 'VALIDATION_ERROR');
  await assert.rejects(run('remove_dashboard_widget', { ...baseArgs, widget_id: second,
    expected_revision: layout.expected_revision, idempotency_key: 'remove-stale-001' }), (e) => e.code === 'VERSION_CONFLICT');
  await run('remove_dashboard_widget', { ...baseArgs, widget_id: second,
    expected_revision: state.revision, idempotency_key: 'remove-001' });
  state = await snapshot();
  assert.equal(state.rows[0].widgets[0].width, 12);
  const added = await run('add_dashboard_widget', { ...baseArgs, source: { database_id: target, view_id: parent },
    expected_revision: state.revision, idempotency_key: 'add-widget-001' });
  state = await snapshot();
  assert.equal(state.rows[1].widgets[0].id, added.widget_id);
  await assert.rejects(run('update_dashboard_widget', { ...baseArgs, widget_id: added.widget_id,
    source: { database_id: db, view_id: view }, expected_revision: state.revision,
    idempotency_key: 'duplicate-001' }), (e) => e.code === 'VALIDATION_ERROR');
  await run('update_dashboard', { ...baseArgs, name: 'داشبورد تازه', expected_revision: state.revision,
    idempotency_key: 'rename-dashboard-001' });
  assert.equal(f.docs.get(target).data.get('views').size, 1);
});

test('rejects inaccessible and mismatched dashboard sources before creating anything', async (t) => {
  const f = fixture(); t.after(f.close);
  const cloud = async (path, token, options) => {
    if (path.includes('/collab/' + target + '/permission')) {
      return { object_id: target, collab_type: 1, can_read: false };
    }
    return f.cloud(path, token, options);
  };
  await assert.rejects(executeExtended('create_dashboard', { database_id: db, view_id: view, name: 'داشبورد',
    widgets: [{ database_id: target, view_id: parent }], idempotency_key: 'deny-dashboard-001' },
  { ...f.context, cloud }), (e) => e.code === 'PERMISSION_DENIED');
  assert.equal(f.writes(), 0);
  await assert.rejects(executeExtended('create_dashboard', { database_id: db, view_id: view, name: 'داشبورد',
    widgets: [{ database_id: db, view_id: parent }], idempotency_key: 'mismatch-dashboard-001' },
  f.context), (e) => e.code === 'RESOURCE_NOT_FOUND');
  assert.equal(f.writes(), 0);
});

test('enforces one parent and rejects cycles in self-referential hierarchies', async (t) => {
  const f = fixture(); t.after(f.close);
  const a = '12345678-1234-4234-8234-123456789111', b = '12345678-1234-4234-8234-123456789222';
  f.addRow(a, 'والد', 1); f.addRow(b, 'فرزند', 2);
  const cloud = async (path, token, options) => {
    const match = new URL(path, 'http://cloud').pathname.match(/\/database\/([^/]+)\/fields$/);
    if (!match) return f.cloud(path, token, options);
    const state = await readNativeDatabase({ cloud: f.cloud, token, workspaceId: ws, databaseId: match[1] });
    try { return describeNativeFields(state).map((field) => ({ id: field.id, name: field.name,
      field_type: ({ 0: 'RichText', 1: 'Number', 10: 'Relation' })[field.type], type_option: field.options })); }
    finally { state.doc.destroy(); }
  };
  const context = { ...f.context, cloud }, native = { cloud, token: 'test', workspaceId: ws, databaseId: db };
  const dbState = await readNativeDatabase(native), revision = dbState.revision; dbState.doc.destroy();
  const relation = await executeExtended('create_relation_field', { database_id: db, target_database_id: db,
    name: 'والد', reciprocal_name: 'فرزندان', two_way: true, hierarchical: true,
    expected_revision: revision, idempotency_key: 'hierarchy-create-001' }, context);
  const rowRevision = async (rowId) => {
    const s = await readNativeRow({ ...native, rowId });
    try { return s.revision; } finally { s.doc.destroy(); }
  };
  const update = async (rowId, fieldId, ids, key) => executeExtended('update_database_row', {
    database_id: db, row_id: rowId, cells: { [fieldId]: ids }, expected_revision: await rowRevision(rowId), idempotency_key: key,
  }, context);
  await update(b, relation.field_id, [a], 'hierarchy-link-001');
  const writes = f.writes();
  await assert.rejects(update(a, relation.field_id, [b], 'hierarchy-cycle-001'), (e) => e.code === 'VALIDATION_ERROR');
  await assert.rejects(update(a, relation.reciprocal_field_id, [a], 'hierarchy-self-001'), (e) => e.code === 'VALIDATION_ERROR');
  assert.equal(f.writes(), writes);
});

test('creates reciprocal relations and mirrors single-row changes with permission checks', async (t) => {
  const f = fixture(); t.after(f.close);
  const sourceRow = '12345678-1234-4234-8234-123456789111';
  const targetRow = '12345678-1234-4234-8234-123456789222';
  const secondSource = '12345678-1234-4234-8234-123456789112';
  const secondTarget = '12345678-1234-4234-8234-123456789223';
  f.addRow(sourceRow, 'فاکتور', 1); f.addRow(targetRow, 'کالا', 2, target);
  f.addRow(secondSource, 'فاکتور دوم', 3); f.addRow(secondTarget, 'کالای دوم', 4, target);
  const cloud = async (path, token, options) => {
    const match = new URL(path, 'http://cloud').pathname.match(/\/database\/([^/]+)\/fields$/);
    if (match) {
      const state = await readNativeDatabase({ cloud: f.cloud, token, workspaceId: ws, databaseId: match[1] });
      try {
        return describeNativeFields(state).map((field) => ({ id: field.id, name: field.name,
          field_type: ({ 0: 'RichText', 1: 'Number', 10: 'Relation' })[field.type],
          type_option: field.type === 10 ? { database_id: field.options.database_id } : field.options }));
      } finally { state.doc.destroy(); }
    }
    return f.cloud(path, token, options);
  };
  const context = { ...f.context, cloud };
  const dbRevision = async (databaseId) => {
    const s = await readNativeDatabase({ cloud, token: 'test', workspaceId: ws, databaseId });
    try { return s.revision; } finally { s.doc.destroy(); }
  };
  const rowRevision = async (databaseId, rowId) => {
    const s = await readNativeRow({ cloud, token: 'test', workspaceId: ws, databaseId, rowId });
    try { return s.revision; } finally { s.doc.destroy(); }
  };
  const links = async (databaseId, rowId, fieldId) => {
    const s = await readNativeRow({ cloud, token: 'test', workspaceId: ws, databaseId, rowId });
    try { return readNativeRelationIds(s, fieldId); } finally { s.doc.destroy(); }
  };
  const relation = await executeExtended('create_relation_field', { database_id: db, name: 'کالا',
    target_database_id: target, two_way: true, reciprocal_name: 'فاکتورها',
    source_limit: 'one', reciprocal_limit: 'one',
    expected_revision: await dbRevision(db), idempotency_key: 'two-way-create-001' }, context);
  const reverse = describeNativeFields(await (async () => {
    const s = await readNativeDatabase({ cloud, token: 'test', workspaceId: ws, databaseId: target });
    t.after(() => s.doc.destroy()); return s;
  })()).find((f) => f.id === relation.reciprocal_field_id);
  assert.equal(reverse.options.reciprocal_field_id, relation.field_id);
  assert.equal(reverse.options.source_limit, 1);
  const args = { database_id: db, row_id: sourceRow, cells: { [relation.field_id]: [targetRow] },
    expected_revision: await rowRevision(db, sourceRow), idempotency_key: 'two-way-add-001' };
  const denied = async (path, token, options) => path.includes('/collab/' + targetRow + '/permission')
    ? { object_id: targetRow, collab_type: 4, can_read: true, can_write: false } : cloud(path, token, options);
  const before = f.writes();
  await assert.rejects(executeExtended('update_database_row', args, { ...context, cloud: denied }),
    (e) => e.code === 'PERMISSION_DENIED');
  assert.equal(f.writes(), before);
  await executeExtended('update_database_row', args, context);
  assert.deepEqual(await links(db, sourceRow, relation.field_id), [targetRow]);
  assert.deepEqual(await links(target, targetRow, relation.reciprocal_field_id), [sourceRow]);
  const beforeLimit = f.writes();
  await assert.rejects(executeExtended('update_database_row', { ...args,
    cells: { [relation.field_id]: [targetRow, secondTarget] } }, context), e => e.code === 'LIMIT_EXCEEDED');
  await assert.rejects(executeExtended('update_database_row', { ...args, row_id: secondSource,
    expected_revision: await rowRevision(db, secondSource) }, context), e => e.code === 'VERSION_CONFLICT');
  await assert.rejects(executeExtended('preview_bulk_link_rows', { database_id: db, field_id: relation.field_id,
    rows: [{ row_id: secondSource, target_row_ids: [targetRow], expected_revision: await rowRevision(db, secondSource) }] }, context),
  e => e.code === 'VERSION_CONFLICT');
  await assert.rejects(executeExtended('create_database_row', { database_id: db,
    cells: { [relation.field_id]: [targetRow] }, idempotency_key: 'limited-create-001' }, context), e => e.code === 'VERSION_CONFLICT');
  assert.equal(f.writes(), beforeLimit);
  assert.deepEqual(await links(db, secondSource, relation.field_id), []);
  await executeExtended('update_database_row', { ...args, cells: { [relation.field_id]: [] },
    expected_revision: await rowRevision(db, sourceRow), idempotency_key: 'two-way-remove-001' }, context);
  assert.deepEqual(await links(target, targetRow, relation.reciprocal_field_id), []);
  await assert.rejects(executeExtended('create_database_row', { database_id: db,
    cells: { [relation.field_id]: [targetRow] }, idempotency_key: 'two-way-bulk-001' }, { ...context, cloud: denied }),
  (e) => e.code === 'PERMISSION_DENIED');
  const interrupted = async (path, token, options) => {
    if (path.endsWith('/' + targetRow + '/web-update')) throw Error('connection lost');
    return cloud(path, token, options);
  };
  await assert.rejects(executeExtended('update_database_row', { ...args,
    expected_revision: await rowRevision(db, sourceRow), idempotency_key: 'two-way-interrupted-001' },
  { ...context, cloud: interrupted }), (e) => e.code === 'PARTIAL_FAILURE' &&
    e.details.source_confirmed && e.details.uncertain_row_id === targetRow);
  assert.deepEqual(await links(db, sourceRow, relation.field_id), [targetRow]);
  assert.deepEqual(await links(target, targetRow, relation.reciprocal_field_id), []);
  await executeExtended('update_database_row', { ...args, expected_revision: await rowRevision(db, sourceRow),
    idempotency_key: 'two-way-repair-001' }, context);
  assert.deepEqual(await links(target, targetRow, relation.reciprocal_field_id), [sourceRow]);
  const single = await executeExtended('create_relation_field', { database_id: db, name: 'کالای اصلی',
    target_database_id: target, source_limit: 'one', expected_revision: await dbRevision(db),
    idempotency_key: 'one-way-single-001' }, context);
  const writes = f.writes();
  await assert.rejects(executeExtended('update_database_row', { database_id: db, row_id: secondSource,
    cells: { [single.field_id]: [targetRow, secondTarget] }, expected_revision: await rowRevision(db, secondSource),
    idempotency_key: 'one-way-single-write' }, context), e => e.code === 'LIMIT_EXCEEDED');
  assert.equal(f.writes(), writes);
  await executeExtended('update_database_row', { database_id: db, row_id: secondSource,
    cells: { [single.field_id]: [secondTarget] }, expected_revision: await rowRevision(db, secondSource),
    idempotency_key: 'one-way-single-valid' }, context);
  assert.deepEqual(await links(db, secondSource, single.field_id), [secondTarget]);
  const many = await executeExtended('create_relation_field', { database_id: db, name: 'کالاهای دیگر',
    target_database_id: target, expected_revision: await dbRevision(db), idempotency_key: 'many-create-001' }, context);
  await executeExtended('update_database_row', { database_id: db, row_id: secondSource,
    cells: { [many.field_id]: [targetRow, secondTarget] }, expected_revision: await rowRevision(db, secondSource),
    idempotency_key: 'many-write-001' }, context);
  const limitArgs = { database_id: db, field_id: many.field_id, source_limit: 'one',
    expected_revision: await dbRevision(db), idempotency_key: 'many-limit-001' };
  await assert.rejects(executeExtended('update_relation_field', limitArgs, context), e => e.code === 'VERSION_CONFLICT');
  await executeExtended('update_database_row', { database_id: db, row_id: secondSource,
    cells: { [many.field_id]: [targetRow] }, expected_revision: await rowRevision(db, secondSource),
    idempotency_key: 'many-trim-001' }, context);
  await executeExtended('update_relation_field', limitArgs, context);
  await assert.rejects(executeExtended('update_database_row', { database_id: db, row_id: secondSource,
    cells: { [many.field_id]: [targetRow, secondTarget] }, expected_revision: await rowRevision(db, secondSource),
    idempotency_key: 'many-reject-001' }, context), e => e.code === 'LIMIT_EXCEEDED');
});

test('previews and rolls back reciprocal bulk links including shared targets', async (t) => {
  const f = fixture(); t.after(f.close);
  const a = '12345678-1234-4234-8234-123456789111', b = '12345678-1234-4234-8234-123456789112';
  const item = '12345678-1234-4234-8234-123456789222';
  f.addRow(a, 'فاکتور اول', 1); f.addRow(b, 'فاکتور دوم', 2); f.addRow(item, 'کالا', 3, target);
  const cloud = async (path, token, options) => {
    const match = new URL(path, 'http://cloud').pathname.match(/\/database\/([^/]+)\/fields$/);
    if (match) {
      const state = await readNativeDatabase({ cloud: f.cloud, token, workspaceId: ws, databaseId: match[1] });
      try {
        return describeNativeFields(state).map((field) => ({ id: field.id, name: field.name,
          field_type: ({ 0: 'RichText', 1: 'Number', 10: 'Relation' })[field.type],
          type_option: field.type === 10 ? { database_id: field.options.database_id } : field.options }));
      } finally { state.doc.destroy(); }
    }
    return f.cloud(path, token, options);
  };
  const storage = {}, store = { update: async (fn) => fn(storage), read: async (fn) => fn(structuredClone(storage)) };
  const context = { ...f.context, cloud, store };
  const revision = async (databaseId, rowId) => {
    const row = await readNativeRow({ cloud, token: 'test', workspaceId: ws, databaseId, rowId });
    try { return row.revision; } finally { row.doc.destroy(); }
  };
  const links = async (databaseId, rowId, fieldId) => {
    const row = await readNativeRow({ cloud, token: 'test', workspaceId: ws, databaseId, rowId });
    try { return readNativeRelationIds(row, fieldId); } finally { row.doc.destroy(); }
  };
  const state = await readNativeDatabase({ cloud, token: 'test', workspaceId: ws, databaseId: db });
  const dbRevision = state.revision; state.doc.destroy();
  const field = await executeExtended('create_relation_field', { database_id: db, name: 'کالا',
    target_database_id: target, two_way: true, reciprocal_name: 'فاکتورها',
    expected_revision: dbRevision, idempotency_key: 'bulk-relation-field' }, context);
  const input = { database_id: db, field_id: field.field_id, rows: [
    { row_id: a, target_row_ids: [item], expected_revision: await revision(db, a) },
    { row_id: b, target_row_ids: [item], expected_revision: await revision(db, b) },
  ] };
  const preview = await executeExtended('preview_bulk_link_rows', input, context);
  assert.equal(preview.two_way, true);
  const run = (name, args) => runAudited(name, args, context, () => executeExtended(name, args, context));
  f.rowDocs.get(item).getMap('data').get('data').get('cells').get('price').set('data', '4');
  await assert.rejects(executeExtended('bulk_link_rows', { preview_id: preview.preview_id, confirm: true,
    idempotency_key: 'bulk-two-way-stale' }, context), (e) => e.code === 'VERSION_CONFLICT');
  const fresh = await executeExtended('preview_bulk_link_rows', input, context);
  const result = await run('bulk_link_rows', { preview_id: fresh.preview_id, confirm: true, idempotency_key: 'bulk-two-way-01' });
  assert.deepEqual(await links(target, item, field.reciprocal_field_id), [a, b]);
  const restored = await run('rollback_changes', { operation_id: result.operationId, confirm: true, idempotency_key: 'bulk-two-way-undo' });
  assert.deepEqual(restored.data.row_ids, [a, b]);
  assert.deepEqual(await links(db, a, field.field_id), []);
  assert.deepEqual(await links(db, b, field.field_id), []);
  assert.deepEqual(await links(target, item, field.reciprocal_field_id), []);
  const retryPreview = await executeExtended('preview_bulk_link_rows', { ...input, rows: [
    { row_id: a, target_row_ids: [item], expected_revision: await revision(db, a) },
    { row_id: b, target_row_ids: [item], expected_revision: await revision(db, b) },
  ] }, context);
  const failingCloud = async (path, token, options) => {
    if (path.endsWith('/' + b + '/web-update')) throw Error('connection lost');
    return cloud(path, token, options);
  };
  await assert.rejects(executeExtended('bulk_link_rows', { preview_id: retryPreview.preview_id, confirm: true,
    idempotency_key: 'bulk-two-way-failure' }, { ...context, cloud: failingCloud }),
  (error) => error.code === 'PARTIAL_FAILURE' && error.details.confirmed_restored.includes(a));
  assert.deepEqual(await links(db, a, field.field_id), []);
  assert.deepEqual(await links(target, item, field.reciprocal_field_id), []);
});

test('creates rows with reciprocal relations after validating all destinations', async (t) => {
  const f = fixture(); t.after(f.close);
  const item = '12345678-1234-4234-8234-123456789222';
  const newIds = ['12345678-1234-4234-8234-123456789111', '12345678-1234-4234-8234-123456789112'];
  f.addRow(item, 'کالا', 3, target);
  const created = [];
  const cloud = async (path, token, options = {}) => {
    const url = new URL(path, 'http://cloud');
    const match = url.pathname.match(/\/database\/([^/]+)\/fields$/);
    if (match) {
      const state = await readNativeDatabase({ cloud: f.cloud, token, workspaceId: ws, databaseId: match[1] });
      try {
        return describeNativeFields(state).map((field) => ({ id: field.id, name: field.name,
          field_type: ({ 0: 'RichText', 1: 'Number', 10: 'Relation' })[field.type], type_option: field.options }));
      } finally { state.doc.destroy(); }
    }
    if (url.pathname === base + '/database/' + db + '/row' && options.method === 'POST') {
      const id = newIds[created.length];
      created.push(options.body.cells);
      f.addRow(id, options.body.cells.title, options.body.cells.price ?? 0);
      return id;
    }
    return f.cloud(path, token, options);
  };
  const context = { ...f.context, cloud };
  const state = await readNativeDatabase({ cloud, token: 'test', workspaceId: ws, databaseId: db });
  const revision = state.revision; state.doc.destroy();
  const field = await executeExtended('create_relation_field', { database_id: db, name: 'کالا',
    target_database_id: target, two_way: true, reciprocal_name: 'فاکتورها',
    expected_revision: revision, idempotency_key: 'create-relation-rows' }, context);
  const rows = newIds.map((_, i) => ({ cells: { title: 'فاکتور ' + i, price: i + 1, [field.field_id]: [item] } }));
  const denied = async (path, token, options) => path.includes('/collab/' + item + '/permission')
    ? { object_id: item, collab_type: 4, can_read: true, can_write: false } : cloud(path, token, options);
  await assert.rejects(executeExtended('bulk_create_database_rows', { database_id: db, rows, idempotency_key: 'denied-create-rows' },
    { ...context, cloud: denied }), (error) => error.code === 'PERMISSION_DENIED');
  assert.equal(created.length, 0);
  const result = await executeExtended('bulk_create_database_rows', { database_id: db, rows, idempotency_key: 'create-rows-001' }, context);
  assert.deepEqual(result.row_ids, newIds);
  assert.ok(created.every((cells) => !Object.hasOwn(cells, field.field_id)));
  const row = await readNativeRow({ cloud, token: 'test', workspaceId: ws, databaseId: target, rowId: item });
  try { assert.deepEqual(readNativeRelationIds(row, field.reciprocal_field_id), newIds); } finally { row.doc.destroy(); }
});

test('creates person and timestamp fields and writes only selectable people', async (t) => {
  const f = fixture(); t.after(f.close);
  const person = '12345678-1234-4234-8234-123456789333', rowId = '12345678-1234-4234-8234-123456789111';
  const fields = f.docs.get(db).data.get('fields'), field = new Y.Map(), options = new Y.Map(), option = new Y.Map();
  field.set('id', 'owner'); field.set('name', 'مسئول'); field.set('ty', 15);
  field.set('type_option', options); options.set('15', option);
  option.set('content', JSON.stringify({ is_single_select: true, persons: [] })); fields.set('owner', field);
  const createdFields = [], createdRows = [];
  const cloud = async (path, token, request = {}) => {
    const url = new URL(path, 'http://cloud');
    if (url.pathname === base + '/mentionable-person') return { persons: [{ person_id: person, invited: false }] };
    if (url.pathname === base + '/database/' + db + '/fields' && request.method === 'POST') {
      createdFields.push(request.body); return 'field-' + createdFields.length;
    }
    if (url.pathname === base + '/database/' + db + '/fields') {
      return [{ id: 'title', field_type: 'RichText' }, { id: 'owner', field_type: 'Person' },
        { id: 'checks', field_type: 'Checklist' }, { id: 'period', field_type: 'DateTime' }];
    }
    if (url.pathname === base + '/database/' + db + '/row' && request.method === 'POST') {
      createdRows.push(request.body.cells); f.addRow(rowId, request.body.cells.title, 0); return rowId;
    }
    return f.cloud(path, token, request);
  };
  const context = { ...f.context, cloud };
  for (const type of ['person', 'created_time', 'last_edited_time']) {
    await executeExtended('create_database_field', { database_id: db, name: type, type,
      ...(type === 'person' ? { single_person: true } : {}), idempotency_key: 'create-field-' + type }, context);
  }
  assert.deepEqual(createdFields.map((f) => f.field_type), [15, 9, 8]);
  assert.equal(JSON.parse(createdFields[0].type_option_data.content).is_single_select, true);
  await assert.rejects(executeExtended('create_database_row', { database_id: db, cells: { owner: [rowId] },
    idempotency_key: 'invalid-owner-001' }, context), (e) => e.code === 'PERMISSION_DENIED');
  assert.equal(createdRows.length, 0);
  await executeExtended('create_database_row', { database_id: db, cells: { title: 'کار', owner: [person] },
    idempotency_key: 'create-owner-001' }, context);
  assert.deepEqual(createdRows[0], { title: 'کار' });
  const row = await readNativeRow({ cloud, token: 'test', workspaceId: ws, databaseId: db, rowId });
  const rowRevision = row.revision;
  try { assert.equal(row.row.get('cells').get('owner').get('data'), JSON.stringify([person])); }
  finally { row.doc.destroy(); }
  const checklist = { options: [{ id: 'first', name: 'بررسی', color: 'Purple' }], selected_option_ids: ['first'] };
  await assert.rejects(executeExtended('update_database_row', { database_id: db, row_id: rowId,
    cells: { checks: { ...checklist, selected_option_ids: ['missing'] } }, expected_revision: rowRevision,
    idempotency_key: 'invalid-checklist' }, context), (e) => e.code === 'INVALID_FIELD_TYPE');
  await assert.rejects(executeExtended('update_database_row', { database_id: db, row_id: rowId,
    cells: { period: { start: '2026-02-31', end: '2026-03-04' } }, expected_revision: rowRevision,
    idempotency_key: 'invalid-period' }, context), (e) => e.code === 'INVALID_FIELD_TYPE');
  const period = { start: '2026-12-01T10:00:00+03:30', end: '2026-12-02T10:00:00+03:30', include_time: true };
  await executeExtended('update_database_row', { database_id: db, row_id: rowId, cells: { checks: checklist, period },
    expected_revision: rowRevision, idempotency_key: 'update-checklist' }, context);
  const checked = await readNativeRow({ cloud, token: 'test', workspaceId: ws, databaseId: db, rowId });
  try {
    assert.deepEqual(JSON.parse(checked.row.get('cells').get('checks').get('data')), checklist);
    const date = checked.row.get('cells').get('period');
    assert.equal(date.get('is_range'), true);
    assert.equal(date.get('end_timestamp'), String(Date.parse(period.end) / 1000));
    assert.equal(date.get('data'), String(Date.parse(period.start) / 1000));
  }
  finally { checked.doc.destroy(); }
});

test('creates both self-relation fields in one database update', async (t) => {
  const f = fixture(); t.after(f.close);
  const native = { cloud: f.cloud, token: 'test', workspaceId: ws, databaseId: db };
  const s = await readNativeDatabase(native);
  const revision = s.revision; s.doc.destroy();
  await assert.rejects(executeExtended('create_relation_field', { database_id: db, name: 'والد',
    target_database_id: db, two_way: true, expected_revision: revision,
    idempotency_key: 'self-relation-invalid' }, f.context), (e) => e.code === 'VALIDATION_ERROR');
  assert.equal(f.writes(), 0);
  const result = await executeExtended('create_relation_field', { database_id: db, name: 'والد',
    target_database_id: db, two_way: true, reciprocal_name: 'فرزندان', expected_revision: revision,
    idempotency_key: 'self-relation-valid' }, f.context);
  const state = await readNativeDatabase(native);
  try {
    const fields = describeNativeFields(state);
    assert.equal(fields.find((f) => f.id === result.field_id).options.reciprocal_field_id, result.reciprocal_field_id);
    assert.equal(fields.find((f) => f.id === result.reciprocal_field_id).options.reciprocal_field_id, result.field_id);
    assert.equal(f.writes(), 1);
  } finally { state.doc.destroy(); }
});

test('stores grid filter trees and queries matching rows with stable pagination', async (t) => {
  const f = fixture(); t.after(f.close);
  const ids = ['12345678-1234-4234-8234-123456789111', '12345678-1234-4234-8234-123456789222',
    '12345678-1234-4234-8234-123456789333'];
  f.addRow(ids[0], 'صندلی', 12); f.addRow(ids[1], 'میز', 8); f.addRow(ids[2], 'صندلی چوبی', 20);
  const cloud = async (path, token, options) => {
    const url = new URL(path, 'http://cloud');
    if (url.pathname.endsWith('/row/detail')) return url.searchParams.get('ids').split(',').map((id) => {
      const row = f.rowDocs.get(id).getMap('data').get('data').get('cells');
      return { id, cells: { 'نام': row.get('title').get('data'), 'قیمت': row.get('price').get('data') } };
    });
    return f.cloud(path, token, options);
  };
  const context = { ...f.context, cloud };
  const run = (name, args) => executeExtended(name, args, context);
  const baseArgs = { database_id: db, view_id: view };
  const revision = async () => {
    const s = await readNativeDatabase({ cloud, token: 'test', workspaceId: ws, databaseId: db });
    try { return s.revision; } finally { s.doc.destroy(); }
  };
  const rules = [{ field_id: 'title', condition: 'starts_with', value: 'صندلی' },
    { field_id: 'price', condition: 'greater_than', value: '10' }];
  const args = { ...baseArgs, operator: 'and', rules, expected_revision: await revision(), idempotency_key: 'grid-filters-001' };
  await run('set_view_filters', args);
  const viewData = await run('get_database_view', baseArgs);
  assert.equal(viewData.filters[0].filter_type, 0);
  assert.deepEqual(viewData.filters[0].children.map((n) => n.ty), [0, 1]);
  const first = await run('query_database_view', { ...baseArgs, limit: 1 });
  assert.deepEqual(first.rows.map((r) => r.id), [ids[0]]);
  assert.equal(first.total, 2);
  const second = await run('query_database_view', { ...baseArgs, limit: 1, cursor: first.next_cursor });
  assert.deepEqual(second.rows.map((r) => r.id), [ids[2]]);
  f.rowDocs.get(ids[2]).getMap('data').get('data').get('cells').get('price').set('data', 21);
  await assert.rejects(run('query_database_view', { ...baseArgs, limit: 1, cursor: first.next_cursor }),
    (e) => e.code === 'VERSION_CONFLICT');
  await assert.rejects(run('set_view_filters', { ...args, idempotency_key: 'grid-filters-stale' }),
    (e) => e.code === 'VERSION_CONFLICT');
  await assert.rejects(run('set_view_filters', { ...args, expected_revision: await revision(),
    rules: [{ field_id: 'price', condition: 'contains', value: '1' }], idempotency_key: 'grid-filters-invalid' }),
  (e) => e.code === 'INVALID_FIELD_TYPE');
  await run('set_view_filters', { ...args, operator: 'or', expected_revision: await revision(),
    rules: [rules[0], { field_id: 'price', condition: 'less_than', value: '10' }],
    idempotency_key: 'grid-filters-or' });
  assert.equal((await run('query_database_view', baseArgs)).total, 3);
  await run('set_view_filters', { ...args, expected_revision: await revision(), rules: [], idempotency_key: 'grid-filters-clear' });
  assert.deepEqual((await run('get_database_view', baseArgs)).filters, []);
});

test('reads native board groups, including multi-select and unassigned rows', async (t) => {
  const f = fixture(); t.after(f.close);
  const ids = ['12345678-1234-4234-8234-123456789111', '12345678-1234-4234-8234-123456789222',
    '12345678-1234-4234-8234-123456789333'];
  ids.forEach((id, i) => f.addRow(id, 'ردیف ' + i, i));
  const database = f.docs.get(db).data;
  const field = new Y.Map(), options = new Y.Map(), content = new Y.Map();
  field.set('id', 'status'); field.set('name', 'وضعیت'); field.set('ty', 4);
  content.set('content', JSON.stringify({ options: [{ id: 'todo', name: 'جدید' }, { id: 'done', name: 'تمام' }] }));
  options.set('4', content); field.set('type_option', options); database.get('fields').set('status', field);
  database.get('views').get(view).set('layout', 1);
  const values = ['todo,done', 'done', ''];
  ids.forEach((id, i) => {
    const cell = new Y.Map(); cell.set('field_type', 4); cell.set('data', values[i]);
    f.rowDocs.get(id).getMap('data').get('data').get('cells').set('status', cell);
  });
  const cloud = async (path, token, options) => {
    const url = new URL(path, 'http://cloud');
    if (url.pathname.endsWith('/row/detail')) return url.searchParams.get('ids').split(',').map((id) => ({ id, cells: {} }));
    return f.cloud(path, token, options);
  };
  const context = { ...f.context, cloud };
  const revision = async () => {
    const state = await readNativeDatabase({ cloud, token: 'test', workspaceId: ws, databaseId: db });
    try { return state.revision; } finally { state.doc.destroy(); }
  };
  await executeExtended('set_view_groups', { database_id: db, view_id: view, field_id: 'status',
    expected_revision: await revision(), idempotency_key: 'board-group-test' }, context);
  const args = { database_id: db, view_id: view };
  const result = await executeExtended('query_database_groups', args, context);
  assert.equal(result.matched_rows, 3);
  assert.deepEqual(result.groups.map((g) => [g.id, g.row_ids]), [
    ['status', [ids[2]]], ['todo', [ids[0]]], ['done', [ids[0], ids[1]]],
  ]);
  const denied = async (path, token, options) => path.includes('/' + ids[1] + '/permission')
    ? { object_id: ids[1], collab_type: 4, can_read: false } : cloud(path, token, options);
  await assert.rejects(executeExtended('query_database_groups', args, { ...context, cloud: denied }),
    (e) => e.code === 'PERMISSION_DENIED');
});

test('decodes checkbox groups and rejects incompatible cell types', () => {
  const cells = new Y.Map(), doc = new Y.Doc(), row = doc.getMap('row');
  row.set('cells', cells);
  const state = { row }, field = { id: 'checked', type: 5 };
  assert.deepEqual(readNativeGroupIds(state, field), ['No']);
  const cell = new Y.Map(); cells.set('checked', cell); cell.set('field_type', 5); cell.set('data', 'true');
  assert.deepEqual(readNativeGroupIds(state, field), ['Yes']);
  cell.set('field_type', 3);
  assert.throws(() => readNativeGroupIds(state, field), (e) => e.code === 'VERSION_CONFLICT');
  doc.destroy();
});

test('calculates weighted goal progress from authorized related key results', async (t) => {
  const f = fixture(); t.after(f.close);
  const goal = '12345678-1234-4234-8234-123456789111';
  const ids = ['12345678-1234-4234-8234-123456789222', '12345678-1234-4234-8234-123456789333'];
  f.addRow(goal, 'هدف', 0, target);
  ids.forEach((id, i) => f.addRow(id, 'نتیجه', i ? 7 : 4));
  const fields = f.docs.get(db).data.get('fields');
  for (const [id, type] of [['goal', 10], ['targetnum', 1], ['weight', 1]]) {
    const field = new Y.Map(); field.set('id', id); field.set('name', id); field.set('ty', type);
    field.set('type_option', new Y.Map()); fields.set(id, field);
    if (type === 10) {
      const option = new Y.Map(); option.set('database_id', target); field.get('type_option').set('10', option);
    }
  }
  ids.forEach((id, i) => {
    const cells = f.rowDocs.get(id).getMap('data').get('data').get('cells');
    const relation = new Y.Map(), links = new Y.Array(); relation.set('field_type', 10); relation.set('data', links);
    links.push([goal]); cells.set('goal', relation);
    for (const [key, value] of [['targetnum', 10], ['weight', i ? 3 : 1]]) {
      const cell = new Y.Map(); cell.set('field_type', 1); cell.set('data', value); cells.set(key, cell);
    }
  });
  const cloud = async (path, token, options) => {
    const url = new URL(path, 'http://cloud'), p = url.pathname;
    if (p === base + '/database/' + db + '/fields') return [
      { id: 'price', name: 'قیمت', field_type: 'Number' }, { id: 'targetnum', name: 'هدف', field_type: 'Number' },
      { id: 'weight', name: 'وزن', field_type: 'Number' }, { id: 'goal', name: 'ارتباط', field_type: 'Relation' },
    ];
    if (p.endsWith('/row/detail')) return url.searchParams.get('ids').split(',').map((id) => ({ id, cells: {} }));
    if (p.endsWith('/json')) {
      const row = f.rowDocs.get(p.split('/').at(-2)).getMap('data').get('data');
      return { collab: { data: row.toJSON() } };
    }
    return f.cloud(path, token, options);
  };
  const args = { goal_database_id: target, goal_row_id: goal, results_database_id: db,
    goal_relation_field_id: 'goal', current_field_id: 'price', target_field_id: 'targetnum', weight_field_id: 'weight' };
  const result = await executeExtended('get_goal_progress', args, { ...f.context, cloud });
  assert.equal(result.progress_percent, 62.5);
  assert.deepEqual(result.results.map((r) => r.progress_percent), [40, 70]);
  assert.equal(calculateGoalProgress([]).progress_percent, null);
  assert.throws(() => calculateGoalProgress([{ id: 'x', current: 1, target: 0 }]), (e) => e.code === 'VALIDATION_ERROR');
  assert.throws(() => validateSchema({ type: 'number', exclusiveMinimum: 0 }, 0), (e) => e.code === 'VALIDATION_ERROR');
});

test('adds and removes task dependencies and rejects a cycle before writing', async (t) => {
  const f = fixture(); t.after(f.close);
  const a = '12345678-1234-4234-8234-123456789111', b = '12345678-1234-4234-8234-123456789222';
  f.addRow(a, 'اول', 1); f.addRow(b, 'دوم', 2);
  const field = new Y.Map(), options = new Y.Map(), option = new Y.Map();
  field.set('id', 'dependency'); field.set('name', 'وابستگی'); field.set('ty', 10);
  field.set('type_option', options); options.set('10', option); option.set('database_id', db);
  f.docs.get(db).data.get('fields').set('dependency', field);
  const cloud = async (path, token, options) => {
    if (path === base + '/database/' + db + '/fields') return [
      { id: 'dependency', name: 'وابستگی', field_type: 'Relation' },
    ];
    return f.cloud(path, token, options);
  };
  const saved = {};
  const store = { async read(fn) { return fn(structuredClone(saved)); }, async update(fn) { return fn(saved); } };
  const context = { ...f.context, cloud, store };
  const revision = async (rowId) => {
    const row = await readNativeRow({ cloud, token: 'test', workspaceId: ws, databaseId: db, rowId });
    try { return row.revision; } finally { row.doc.destroy(); }
  };
  const args = { database_id: db, task_row_id: a, depends_on_row_id: b, dependency_field_id: 'dependency' };
  await executeExtended('add_task_dependency', { ...args, expected_revision: await revision(a), idempotency_key: 'dependency-add' }, context);
  const writes = f.writes();
  await assert.rejects(executeExtended('add_task_dependency', { ...args, task_row_id: b, depends_on_row_id: a,
    expected_revision: await revision(b), idempotency_key: 'dependency-cycle' }, context),
  (e) => e.code === 'VALIDATION_ERROR');
  assert.equal(f.writes(), writes);
  await executeExtended('remove_task_dependency', { ...args, expected_revision: await revision(a),
    idempotency_key: 'dependency-remove' }, context);
  const row = await readNativeRow({ cloud, token: 'test', workspaceId: ws, databaseId: db, rowId: a });
  try { assert.equal(readNativeRelationIds(row, 'dependency').length, 0); } finally { row.doc.destroy(); }
  const relation = { database_id: db, row_id: a, field_id: 'dependency', target_row_id: b };
  await executeExtended('add_row_relation', { ...relation, expected_revision: await revision(a),
    idempotency_key: 'relation-add-001' }, context);
  const unchanged = await executeExtended('add_row_relation', { ...relation, expected_revision: await revision(a),
    idempotency_key: 'relation-add-002' }, context);
  assert.equal(unchanged.unchanged, true);
  await executeExtended('remove_row_relation', { ...relation, expected_revision: await revision(a),
    idempotency_key: 'relation-remove-001' }, context);
  const bulk = await executeExtended('preview_bulk_link_rows', { database_id: db, field_id: 'dependency', rows: [
    { row_id: a, target_row_ids: [b], expected_revision: await revision(a) },
    { row_id: b, target_row_ids: [a], expected_revision: await revision(b) },
  ] }, context);
  assert.deepEqual(bulk.rows.map((r) => r.added), [1, 1]);
  const applied = await executeExtended('bulk_link_rows', { preview_id: bulk.preview_id, confirm: true,
    idempotency_key: 'bulk-links-001' }, context);
  assert.deepEqual(applied.row_ids, [a, b]);
  await assert.rejects(executeExtended('bulk_link_rows', { preview_id: bulk.preview_id, confirm: true,
    idempotency_key: 'bulk-links-002' }, context), (e) => e.code === 'VERSION_CONFLICT');
});

test('moves a row in an unfiltered grid and rejects stale revisions', async (t) => {
  const f = fixture(); t.after(f.close);
  const ids = ['12345678-1234-4234-8234-123456789111', '12345678-1234-4234-8234-123456789222',
    '12345678-1234-4234-8234-123456789333'];
  ids.forEach((id) => f.addRow(id, 'ردیف', 1));
  const native = { cloud: f.cloud, token: 'test', workspaceId: ws, databaseId: db };
  const state = await readNativeDatabase(native);
  const revision = state.revision; state.doc.destroy();
  const args = { database_id: db, view_id: view, row_id: ids[0], after_row_id: ids[2], expected_revision: revision,
    idempotency_key: 'move-row-001' };
  await executeExtended('move_database_row', args, f.context);
  const orders = f.docs.get(db).data.get('views').get(view).get('row_orders').toArray();
  assert.deepEqual(orders.map((r) => r.id), [ids[1], ids[2], ids[0]]);
  await assert.rejects(executeExtended('move_database_row', { ...args, idempotency_key: 'move-row-002' }, f.context),
    (e) => e.code === 'VERSION_CONFLICT');
});

test('duplicates simple rows and rejects rows with documents before writing', async (t) => {
  const f = fixture(); t.after(f.close);
  const rowId = '12345678-1234-4234-8234-123456789111', copyId = '12345678-1234-4234-8234-123456789222';
  f.addRow(rowId, 'صندلی', 12);
  let hasDoc = true, writes = 0, body;
  const cloud = async (path, token, options = {}) => {
    const url = new URL(path, 'http://cloud');
    if (url.pathname.endsWith('/row/detail')) return [{ id: rowId, has_doc: hasDoc }];
    if (url.pathname.endsWith('/row') && options.method === 'POST') {
      writes++; body = options.body; return copyId;
    }
    return f.cloud(path, token, options);
  };
  const state = await readNativeDatabase({ cloud, token: 'test', workspaceId: ws, databaseId: db });
  const dbRevision = state.revision; state.doc.destroy();
  const row = await readNativeRow({ cloud, token: 'test', workspaceId: ws, databaseId: db, rowId });
  const rowRevision = row.revision; row.doc.destroy();
  const args = { database_id: db, row_id: rowId, expected_revision: rowRevision, expected_database_revision: dbRevision,
    idempotency_key: 'duplicate-row-001' };
  const context = { ...f.context, cloud };
  await assert.rejects(executeExtended('duplicate_database_row', args, context), (e) => e.code === 'UNSUPPORTED_CAPABILITY');
  assert.equal(writes, 0);
  hasDoc = false;
  const result = await executeExtended('duplicate_database_row', args, context);
  assert.equal(result.row_id, copyId); assert.equal(writes, 1);
  assert.deepEqual(body.cells, { title: 'صندلی', price: 12 });
});

test('assigns only selectable workspace people and respects single selection', async (t) => {
  const f = fixture(); t.after(f.close);
  const rowId = '12345678-1234-4234-8234-123456789111', person = '12345678-1234-4234-8234-123456789222';
  const other = '12345678-1234-4234-8234-123456789333';
  f.addRow(rowId, 'تسک', 1);
  const field = new Y.Map(), options = new Y.Map(), option = new Y.Map();
  field.set('id', 'owner'); field.set('name', 'مسئول'); field.set('ty', 15); field.set('type_option', options);
  options.set('15', option); option.set('is_single_select', true); f.docs.get(db).data.get('fields').set('owner', field);
  const cloud = async (path, token, options) => path === base + '/mentionable-person'
    ? { persons: [{ person_id: person, invited: false }, { person_id: other, invited: true }] } : f.cloud(path, token, options);
  const context = { ...f.context, cloud };
  const row = await readNativeRow({ cloud, token: 'test', workspaceId: ws, databaseId: db, rowId });
  const expected = row.revision; row.doc.destroy();
  const args = { database_id: db, row_id: rowId, person_field_id: 'owner', expected_revision: expected,
    person_ids: [person], idempotency_key: 'assign-task-001' };
  await assert.rejects(executeExtended('assign_task', { ...args, person_ids: [other] }, context), (e) => e.code === 'PERMISSION_DENIED');
  await assert.rejects(executeExtended('assign_task', { ...args, person_ids: [person, other] }, context),
    (e) => e.code === 'VALIDATION_ERROR');
  const result = await executeExtended('assign_task', args, context);
  assert.equal(result.notification_sent, false);
  const saved = await readNativeRow({ cloud, token: 'test', workspaceId: ws, databaseId: db, rowId });
  try { assert.equal(saved.row.get('cells').get('owner').get('data'), JSON.stringify([person])); }
  finally { saved.doc.destroy(); }
});

test('pages overdue and assigned tasks with explicit date and account checks', async (t) => {
  const f = fixture(); t.after(f.close);
  const person = '12345678-1234-4234-8234-123456789999';
  const ids = ['12345678-1234-4234-8234-123456789111', '12345678-1234-4234-8234-123456789222'];
  ids.forEach((id) => f.addRow(id, 'تسک', 1));
  const fields = f.docs.get(db).data.get('fields');
  for (const [id, type] of [['due', 2], ['done', 5], ['owner', 15]]) {
    const field = new Y.Map(); field.set('id', id); field.set('ty', type); fields.set(id, field);
  }
  ids.forEach((id, i) => {
    const cells = f.rowDocs.get(id).getMap('data').get('data').get('cells');
    for (const [key, type, value] of [['due', 2, String(Date.parse('2026-12-10T12:00:00Z') / 1000)],
      ['done', 5, i ? 'true' : 'false'], ['owner', 15, JSON.stringify([person])]]) {
      const cell = new Y.Map(); cell.set('field_type', type); cell.set('data', value); cells.set(key, cell);
    }
  });
  const cloud = async (path, token, options) => {
    const url = new URL(path, 'http://cloud');
    if (url.pathname.endsWith('/row/detail')) return url.searchParams.get('ids').split(',').map((id) => ({ id, cells: {} }));
    if (path === base + '/mentionable-person') return { persons: [{ uuid: person, invited: false }] };
    if (path === '/api/user/profile') return { uuid: person };
    return f.cloud(path, token, options);
  };
  const context = { ...f.context, cloud, userId: person };
  const args = { database_id: db, due_field_id: 'due', completed_field_id: 'done', timezone: 'UTC', as_of: '2026-12-15', limit: 1 };
  const first = await executeExtended('list_overdue_tasks', args, context);
  assert.deepEqual(first.rows, [{ row_id: ids[0], due_date: '2026-12-10' }]);
  const next = await executeExtended('list_overdue_tasks', { ...args, cursor: first.next_cursor }, context);
  assert.deepEqual(next.rows, []);
  await assert.rejects(executeExtended('list_overdue_tasks', { ...args, as_of: '2026-12-16', cursor: first.next_cursor }, context),
    (e) => e.code === 'VERSION_CONFLICT');
  const mine = await executeExtended('list_my_tasks', { database_id: db, person_field_id: 'owner', completed_field_id: 'done' }, context);
  assert.deepEqual(mine.rows, [{ row_id: ids[0] }]);
});

test('previews project plans, checks schema and records partial execution', async (t) => {
  const f = fixture(); t.after(f.close);
  const field = new Y.Map(), options = new Y.Map(), option = new Y.Map();
  field.set('id', 'project'); field.set('ty', 10); field.set('type_option', options);
  options.set('10', option); option.set('database_id', target); f.docs.get(db).data.get('fields').set('project', field);
  const saved = {};
  const store = { async read(fn) { return fn(structuredClone(saved)); }, async update(fn) { return fn(saved); } };
  let writes = 0;
  const cloud = async (path, token, options) => {
    if (path === base + '/database/' + db + '/fields') return [
      { id: 'title', name: 'نام', field_type: 'RichText' }, { id: 'project', name: 'پروژه', field_type: 'Relation' },
    ];
    if (path === base + '/database/' + target + '/fields') return [{ id: 'title', name: 'نام', field_type: 'RichText' }];
    if (path.endsWith('/row') && options?.method === 'POST') {
      writes++;
      if (writes === 3) throw Error('connection lost');
      const id = '12345678-1234-4234-8234-12345678900' + writes;
      f.addRow(id, 'جدید', 1, path.includes(target) ? target : db);
      return id;
    }
    return f.cloud(path, token, options);
  };
  const context = { ...f.context, cloud, store };
  const plan = { project_database_id: target, project_title_field_id: 'title', project_title: 'پروژه',
    task_database_id: db, task_title_field_id: 'title', task_relation_field_id: 'project', task_titles: ['اول', 'دوم'] };
  const preview = await executeExtended('preview_project_plan', plan, context);
  assert.equal(writes, 0);
  field.set('name', 'تغییر');
  await assert.rejects(executeExtended('apply_project_plan', { plan_id: preview.plan_id, confirm: true,
    idempotency_key: 'plan-schema-change' }, context), (e) => e.code === 'VERSION_CONFLICT');
  assert.equal(writes, 0);
  field.delete('name');
  await assert.rejects(executeExtended('apply_project_plan', { plan_id: preview.plan_id, confirm: false,
    idempotency_key: 'plan-confirm-no' }, context), (e) => e.code === 'VALIDATION_ERROR');
  await assert.rejects(executeExtended('apply_project_plan', { plan_id: preview.plan_id, confirm: true,
    idempotency_key: 'plan-confirm-yes' }, context), (e) => e.code === 'PARTIAL_FAILURE' &&
    e.details.confirmed_task_ids.length === 1 && e.details.uncertain_step === 'task:1');
  assert.equal(saved.projectPlans[preview.plan_id].status, 'unknown');
  await assert.rejects(executeExtended('apply_project_plan', { plan_id: preview.plan_id, confirm: true,
    idempotency_key: 'plan-confirm-again' }, context), (e) => e.code === 'VERSION_CONFLICT');
  const second = await executeExtended('preview_project_plan', { ...plan, task_titles: ['تکمیل'] }, context);
  const result = await executeExtended('apply_project_plan', { plan_id: second.plan_id, confirm: true,
    idempotency_key: 'plan-success-001' }, context);
  assert.equal(result.task_row_ids.length, 1);
  assert.equal(saved.projectPlans[second.plan_id].status, 'complete');
});

test('adds and renames select options without deleting IDs and updates group columns', async (t) => {
  const f = fixture(); t.after(f.close);
  const data = f.docs.get(db).data, field = new Y.Map(), types = new Y.Map(), option = new Y.Map();
  data.get('fields').set('status', field);
  field.set('id', 'status'); field.set('name', 'وضعیت'); field.set('ty', 3); field.set('type_option', types);
  types.set('3', option);
  option.set('content', JSON.stringify({ disable_color: false, extra: 'keep',
    options: [{ id: 'open', name: 'باز', color: 'Purple', extra: 1 }] }));
  const groups = new Y.Array(), group = new Y.Map(), columns = new Y.Array(), column = new Y.Map();
  data.get('views').get(view).set('groups', groups);
  groups.push([group]); group.set('field_id', 'status'); group.set('groups', columns);
  column.set('id', 'open'); column.set('visible', true); columns.push([column]);
  const native = { cloud: f.cloud, token: 'test', workspaceId: ws, databaseId: db };
  const revision = async () => { const s = await readNativeDatabase(native); try { return s.revision; } finally { s.doc.destroy(); } };
  const args = { database_id: db, field_id: 'status', expected_revision: await revision(),
    options: [{ id: 'open', name: 'در انتظار' }, { name: 'بسته', color: 'Green' }], idempotency_key: 'select-options-001' };
  const result = await executeExtended('set_database_select_options', args, f.context);
  assert.equal(result.options[0].id, 'open'); assert.equal(result.options[0].extra, 1);
  assert.equal(result.options[1].color, 'Green');
  const state = await readNativeDatabase(native);
  try {
    const stored = JSON.parse(describeNativeFields(state).find((f) => f.id === 'status').options.content);
    assert.equal(stored.extra, 'keep');
    const ids = state.database.get('views').get(view).get('groups').get(0).get('groups').toArray().map((c) => c.get('id'));
    assert.deepEqual(ids, ['open', result.options[1].id]);
  } finally { state.doc.destroy(); }
  await assert.rejects(executeExtended('set_database_select_options', { ...args, expected_revision: await revision(),
    options: [{ id: 'open', name: 'در انتظار' }] }, f.context), (e) => e.code === 'VALIDATION_ERROR');
  await assert.rejects(executeExtended('set_database_select_options', args, f.context), (e) => e.code === 'VERSION_CONFLICT');
  const filters = new Y.Array(), groupFilter = new Y.Map(), children = new Y.Array(), leaf = new Y.Map();
  data.get('views').get(view).set('filters', filters);
  filters.push([groupFilter]); groupFilter.set('filter_type', 0); groupFilter.set('children', children);
  children.push([leaf]); leaf.set('filter_type', 2); leaf.set('field_id', 'status'); leaf.set('content', 'open,other');
  const storage = {};
  const context = { ...f.context, store: { update: async (fn) => fn(storage) } };
  const writes = f.writes();
  const preview = await executeExtended('preview_changes', { operation: 'delete_select_option',
    database_id: db, field_id: 'status', option_id: 'open' }, context);
  assert.equal(preview.option.name, 'در انتظار'); assert.equal(f.writes(), writes);
  await assert.rejects(executeExtended('delete_select_option', { preview_id: preview.preview_id, confirm: false,
    idempotency_key: 'delete-option-no' }, context), (e) => e.code === 'VALIDATION_ERROR');
  await executeExtended('delete_select_option', { preview_id: preview.preview_id, confirm: true,
    idempotency_key: 'delete-option-yes' }, context);
  const after = await readNativeDatabase(native);
  try {
    const stored = JSON.parse(describeNativeFields(after).find((f) => f.id === 'status').options.content);
    assert.deepEqual(stored.options.map((o) => o.id), [result.options[1].id]);
    const v = after.database.get('views').get(view);
    assert.deepEqual(v.get('groups').get(0).get('groups').toArray().map((c) => c.get('id')), [result.options[1].id]);
    assert.equal(v.get('filters').get(0).get('children').get(0).get('content'), 'other');
  } finally { after.doc.destroy(); }
  await assert.rejects(executeExtended('delete_select_option', { preview_id: preview.preview_id, confirm: true,
    idempotency_key: 'delete-option-again' }, context), (e) => e.code === 'VERSION_CONFLICT');
});

test('duplicates simple fields and copies cells only after checking row permissions', async (t) => {
  const f = fixture(); t.after(f.close);
  const rowId = '12345678-1234-4234-8234-123456789111';
  f.addRow(rowId, 'صندلی', 12);
  const data = f.docs.get(db).data;
  data.get('fields').get('title').set('is_primary', true);
  const viewData = data.get('views').get(view);
  viewData.get('field_orders').push([{ id: 'title' }, { id: 'price' }]);
  const setting = new Y.Map(); setting.set('visibility', 1); viewData.get('field_settings').set('title', setting);
  const native = { cloud: f.cloud, token: 'test', workspaceId: ws, databaseId: db };
  const revision = async () => { const s = await readNativeDatabase(native); try { return s.revision; } finally { s.doc.destroy(); } };
  const args = { database_id: db, field_id: 'title', name: 'نام دوم', copy_values: true,
    expected_revision: await revision(), idempotency_key: 'duplicate-field-001' };
  const denied = async (path, token, options) => path.includes('/collab/' + rowId + '/permission')
    ? { object_id: rowId, collab_type: 4, can_read: true, can_write: false } : f.cloud(path, token, options);
  await assert.rejects(executeExtended('duplicate_database_field', args, { ...f.context, cloud: denied }),
    (e) => e.code === 'PERMISSION_DENIED');
  assert.equal(f.writes(), 0);
  const result = await executeExtended('duplicate_database_field', args, f.context);
  assert.deepEqual(result.copied_row_ids, [rowId]);
  const s = await readNativeDatabase(native);
  try {
    const field = s.database.get('fields').get(result.field_id);
    assert.equal(field.get('is_primary'), false);
    assert.deepEqual(s.database.get('views').get(view).get('field_orders').toArray().map((f) => f.id),
      ['title', result.field_id, 'price']);
    assert.equal(s.database.get('views').get(view).get('field_settings').get(result.field_id).get('visibility'), 1);
  } finally { s.doc.destroy(); }
  const r = await readNativeRow({ ...native, rowId });
  try { assert.equal(r.row.get('cells').get(result.field_id).get('data'), 'صندلی'); } finally { r.doc.destroy(); }
  await assert.rejects(executeExtended('duplicate_database_field', { ...args, name: 'تازه' }, f.context),
    (e) => e.code === 'VERSION_CONFLICT');
});

test('previews database restore and submits a checkpointed idempotent job', async (t) => {
  const f = fixture(); t.after(f.close);
  const storage = {}, job = { job_id: dashboard, workspace_id: ws, database_id: db, target_version: parent, state: 'queued' };
  const submissions = [];
  const cloud = async (path, token, options = {}) => {
    if (path.includes('/history/restore-jobs/')) return job;
    if (path.includes('/history/') && path.endsWith('/restore-jobs')) { submissions.push(options); return job; }
    if (path.includes('/history?')) return [{ version: parent, changed_at: '2026-12-01T00:00:00Z' }];
    return f.cloud(path, token, options);
  };
  const context = { ...f.context, cloud, store: { update: async (fn) => fn(storage) } };
  const run = (name, args) => executeExtended(name, args, context);
  const preview = await run('preview_changes', { operation: 'restore_database_version', database_id: db, version_id: parent });
  assert.equal(submissions.length, 0); assert.equal(preview.requires_confirmation, true);
  const args = { preview_id: preview.preview_id, confirm: true, idempotency_key: 'restore-database-001' };
  await assert.rejects(run('restore_database_version', { ...args, confirm: false }), (e) => e.code === 'VALIDATION_ERROR');
  const result = await run('restore_database_version', args);
  assert.equal(result.job.job_id, dashboard);
  assert.equal(submissions[0].body.require_checkpoint, true);
  assert.match(submissions[0].idempotencyKey, /^[a-f0-9]{64}$/);
  assert.equal((await run('get_database_restore_job', { database_id: db, job_id: dashboard })).state, 'queued');
  await assert.rejects(run('restore_database_version', args), (e) => e.code === 'VERSION_CONFLICT');
  const stale = await run('preview_changes', { operation: 'restore_database_version', database_id: db, version_id: parent });
  f.docs.get(db).data.get('fields').get('price').set('name', 'تغییر');
  await assert.rejects(run('restore_database_version', { ...args, preview_id: stale.preview_id }), (e) => e.code === 'VERSION_CONFLICT');
  assert.equal(submissions.length, 1);
});

test('reads page and row history only after checking access', async (t) => {
  const f = fixture(); t.after(f.close);
  const rowId = '12345678-1234-4234-8234-123456789111';
  f.addRow(rowId, 'تسک', 12);
  const versionId = parent, doc = new Y.Doc(), document = new Y.Map(), blocks = new Y.Map(), meta = new Y.Map();
  const children = new Y.Map(), texts = new Y.Map(), root = new Y.Map();
  doc.getMap('data').set('document', document); document.set('page_id', 'root');
  document.set('blocks', blocks); document.set('meta', meta); meta.set('children_map', children); meta.set('text_map', texts);
  blocks.set('root', root); root.set('id', 'root'); root.set('ty', 'page'); root.set('children', 'root');
  children.set('root', new Y.Array());
  appendNativeBlocks({ doc, blocks, children, texts, rootId: 'root', rootChildren: children.get('root') }, [{ type: 'paragraph', text: 'قدیمی' }]);
  const bytes = Y.encodeStateAsUpdate(doc); doc.destroy();
  let deny = false;
  const cloud = async (path, token, options) => {
    if (path.includes('/page-view/')) return { view: { view_id: view, layout: 0 } };
    if (path.includes('/collab/' + view + '/permission')) return { object_id: view, collab_type: 0, can_read: !deny };
    if (path.includes('/history/')) { assert.equal(options.binary, true); return bytes; }
    if (path.includes('/history')) return [{ version: versionId }];
    return f.cloud(path, token, options);
  };
  const ctx = { ...f.context, cloud };
  const list = await executeExtended('list_page_versions', { page_id: view }, ctx);
  assert.equal(list.versions[0].version, versionId);
  const preview = await executeExtended('get_page_version', { page_id: view, version_id: versionId }, ctx);
  assert.equal(preview.blocks[0].text, 'قدیمی');
  const history = await executeExtended('get_row_history', { database_id: db, row_id: rowId }, ctx);
  assert.equal(history.versions.length, 1);
  deny = true;
  await assert.rejects(executeExtended('get_page_version', { page_id: view, version_id: versionId }, ctx), (e) => e.code === 'PERMISSION_DENIED');
});

test('completes tasks only through checkbox fields with a current row revision', async (t) => {
  const f = fixture(); t.after(f.close);
  const rowId = '12345678-1234-4234-8234-123456789111';
  f.addRow(rowId, 'تسک', 12);
  const cloud = async (path, token, options) => path.endsWith('/fields')
    ? [...await f.cloud(path, token, options), { id: 'done', name: 'انجام شد', field_type: 'Checkbox' }]
    : f.cloud(path, token, options);
  const native = { cloud, token: 'test', workspaceId: ws, databaseId: db, rowId };
  const row = await readNativeRow(native); const revision = row.revision; row.doc.destroy();
  const args = { database_id: db, row_id: rowId, completed_field_id: 'done', completed: true,
    expected_revision: revision, idempotency_key: 'complete-task-001' };
  await assert.rejects(executeExtended('complete_task', { ...args, completed_field_id: 'price' }, { ...f.context, cloud }),
    (e) => e.code === 'INVALID_FIELD_TYPE');
  await executeExtended('complete_task', args, { ...f.context, cloud });
  const updated = await readNativeRow(native);
  try { assert.equal(updated.row.get('cells').get('done').get('data'), 'true'); } finally { updated.doc.destroy(); }
  await assert.rejects(executeExtended('complete_task', args, { ...f.context, cloud }), (e) => e.code === 'VERSION_CONFLICT');
});

test('switches only empty fields and rejects existing cells and view dependencies', async (t) => {
  const f = fixture(); t.after(f.close);
  const rowId = '12345678-1234-4234-8234-123456789111';
  f.addRow(rowId, 'صندلی', 12);
  const data = f.docs.get(db).data, fields = data.get('fields'), viewData = data.get('views').get(view);
  const empty = new Y.Map();
  fields.set('empty', empty);
  for (const [k, v] of Object.entries({ id: 'empty', name: 'خالی', ty: 0 })) empty.set(k, v);
  empty.set('type_option', new Y.Map());
  viewData.get('field_orders').push([{ id: 'title' }, { id: 'price' }, { id: 'empty' }]);
  const native = { cloud: f.cloud, token: 'test', workspaceId: ws, databaseId: db };
  const revision = async () => { const s = await readNativeDatabase(native); try { return s.revision; } finally { s.doc.destroy(); } };
  const args = { database_id: db, field_id: 'empty', new_type: 'url', expected_revision: await revision(), idempotency_key: 'switch-field-001' };
  await assert.rejects(executeExtended('change_database_field_type', { ...args, field_id: 'price' }, f.context),
    (e) => e.code === 'UNSUPPORTED_CAPABILITY');
  assert.equal(f.writes(), 0);
  const sort = new Y.Map(); sort.set('field_id', 'empty'); viewData.get('sorts').push([sort]);
  await assert.rejects(executeExtended('change_database_field_type', { ...args, expected_revision: await revision() }, f.context),
    (e) => e.code === 'VALIDATION_ERROR');
  viewData.get('sorts').delete(0, 1);
  const result = await executeExtended('change_database_field_type', { ...args, expected_revision: await revision() }, f.context);
  assert.equal(result.type, 'url');
  assert.equal(empty.get('ty'), 6);
  assert.equal(empty.get('type_option').get('6').get('url'), '');
  const number=await executeExtended('change_database_field_type', {...args,new_type:'number',
    expected_revision:await revision(),idempotency_key:'switch-field-002'},f.context);
  assert.equal(number.type,'number');
  assert.equal(empty.get('ty'),1);
  assert.equal(empty.get('type_option').get('1').get('format'),0);
  assert.equal(f.rowDocs.get(rowId).getMap('data').get('data').get('cells').get('price').get('data'), 12);
});

test('type conversion checks deleted rows even when the row listing omits them',async t=>{
  const f=fixture();t.after(f.close);
  const rowId='12345678-1234-4234-8234-123456789111';
  f.addRow(rowId,'Archived',12);
  for (const viewData of f.docs.get(db).data.get('views').values()) {
    const orders=viewData.get('row_orders');orders.delete(0,1);orders.insert(0,[{id:rowId,is_deleted:true}]);
  }
  const cloud=(path,token,options)=>path.endsWith('/database/'+db+'/row') ? Promise.resolve([]) : f.cloud(path,token,options);
  const native={cloud,token:'test',workspaceId:ws,databaseId:db};
  const state=await readNativeDatabase(native), revision=state.revision;state.doc.destroy();
  await assert.rejects(checkEmptyDatabaseFieldType(native,'price','url',revision),
    error=>error.code==='UNSUPPORTED_CAPABILITY' && error.details.reason==='field_not_empty');
  assert.equal(f.writes(),0);
});

test('backs up, removes and restores an empty managed field with its original identity',async t=>{
  const f=fixture();t.after(f.close);
  const rowId='12345678-1234-4234-8234-123456789111';f.addRow(rowId,'Archived',12);
  const viewData=f.docs.get(db).data.get('views').get(view);
  viewData.get('field_orders').push([{id:'title'},{id:'price'}]);
  const native={cloud:f.cloud,token:'test',workspaceId:ws,databaseId:db};
  const revision=async()=>{const s=await readNativeDatabase(native);try{return s.revision;}finally{s.doc.destroy();}};
  await assert.rejects(managedFieldOperations.prepareRemove(native,'price',await revision()),
    e=>e.details?.reason==='field_not_empty');
  f.rowDocs.get(rowId).getMap('data').get('data').get('cells').delete('price');
  const initial=await revision(), snapshot=await managedFieldOperations.prepareRemove(native,'price',initial);
  await managedFieldOperations.remove(native,'price',initial);
  assert.equal(f.docs.get(db).data.get('fields').has('price'),false);
  const backup={field_id:'price',property:'قیمت',snapshot};
  const restoreRevision=await managedFieldOperations.prepareRestore(native,backup);
  await managedFieldOperations.restore(native,backup,restoreRevision);
  assert.equal(f.docs.get(db).data.get('fields').get('price').get('name'),'قیمت');
  assert.deepEqual(viewData.get('field_orders').toArray().map(item=>item.id),['title','price']);
});

test('backs up populated managed cells and resumes an interrupted restore without overwriting edits', async t => {
  const f=fixture();t.after(f.close);
  const ids=['12345678-1234-4234-8234-123456789111','12345678-1234-4234-8234-123456789112'];
  for (const [index,id] of ids.entries()) f.addRow(id,'ردیف '+index,index*12);
  const empty='12345678-1234-4234-8234-123456789113';
  f.addRow(empty,'بدون مقدار',0);
  f.rowDocs.get(empty).getMap('data').get('data').get('cells').delete('price');
  const viewData=f.docs.get(db).data.get('views').get(view);
  viewData.get('field_orders').push([{id:'title'},{id:'price'}]);
  let interrupt=false;
  const cloud=async (path,token,options)=>{
    const result=await f.cloud(path,token,options);
    if (interrupt && options?.body?.collab_type===4) {interrupt=false;throw Error('lost response');}
    return result;
  };
  const native={cloud,token:'test',userId:'test',workspaceId:ws,databaseId:db};
  const revision=async()=>{const state=await readNativeDatabase(native);try{return state.revision;}finally{state.doc.destroy();}};
  const cells=id=>f.rowDocs.get(id).getMap('data').get('data').get('cells');
  const initial=await revision(), prepared=await prepareManagedFieldDataRemoval(native,'price',initial);
  assert.equal(prepared.dataRows,2);
  assert.equal((await prepareManagedFieldDataRemoval(native,'price',initial)).dataRevision,prepared.dataRevision);
  cells(ids[0]).get('price').set('data',99);
  await assert.rejects(removeManagedFieldData(native,'price',initial,prepared.dataRevision),{code:'VERSION_CONFLICT'});
  assert.equal(f.writes(),0);
  cells(ids[0]).get('price').set('data',0);
  const fresh=await prepareManagedFieldDataRemoval(native,'price',initial);
  await removeManagedFieldData(native,'price',initial,fresh.dataRevision);
  assert.equal(f.docs.get(db).data.get('fields').has('price'),false);
  const backup={field_id:'price',property:'قیمت',field_type:'number',snapshot:fresh.snapshot,status:'deleted'};
  cells(ids[0]).delete('price');cells(ids[1]).delete('price');
  const plan=await prepareManagedFieldDataRestore(native,backup,await revision());
  cells(ids[1]).set('price',new Y.Map([['field_type',1],['data',777]]));
  await assert.rejects(prepareManagedFieldDataRestore(native,backup,await revision()),{code:'VERSION_CONFLICT'});
  await assert.rejects(restoreManagedFieldData(native,backup,plan.revision,plan.dataRevision),{code:'VERSION_CONFLICT'});
  assert.equal(cells(ids[1]).get('price').get('data'),777);
  cells(ids[1]).delete('price');
  const restore=await prepareManagedFieldDataRestore(native,backup,await revision());
  await assert.rejects(restoreManagedFieldData({...native,userId:'other'},backup,restore.revision,restore.dataRevision),
    {code:'PERMISSION_DENIED'});
  assert.equal(f.docs.get(db).data.get('fields').has('price'),false);
  interrupt=true;
  await assert.rejects(restoreManagedFieldData(native,backup,restore.revision,restore.dataRevision),/lost response/);
  assert.equal(f.docs.get(db).data.get('fields').has('price'),true);
  assert.equal(await inspectManagedFieldDataRestore(native,backup,await revision()),false);
  await assert.rejects(prepareManagedFieldDataRestore(native,backup,await revision()),{code:'VERSION_CONFLICT'});
  backup.status='restore_pending';
  const field=f.docs.get(db).data.get('fields').get('price');
  field.get('type_option').set('changed',true);
  await assert.rejects(prepareManagedFieldDataRestore(native,backup,await revision()),{code:'VERSION_CONFLICT'});
  field.get('type_option').delete('changed');
  const resume=await prepareManagedFieldDataRestore(native,backup,await revision());
  await restoreManagedFieldData(native,backup,resume.revision,resume.dataRevision);
  assert.equal(await inspectManagedFieldDataRestore(native,backup,await revision()),true);
  assert.equal(cells(ids[0]).get('price').get('data'),0);
  assert.equal(cells(ids[1]).get('price').get('data'),12);
  assert.equal(f.rowDocs.get(ids[1]).getMap('data').get('data').get('last_edited_by'),'123');
  assert.equal(cells(empty).has('price'),false);
  assert.deepEqual(viewData.get('field_orders').toArray().map(item=>item.id),['title','price']);
});

test('requires write access to every row before backing up populated fields',async t=>{
  const f=fixture();t.after(f.close);
  const id='12345678-1234-4234-8234-123456789111';f.addRow(id,'نام',12);
  f.docs.get(db).data.get('views').get(view).get('field_orders').push([{id:'title'},{id:'price'}]);
  const cloud=async(path,token,options)=>{
    const result=await f.cloud(path,token,options);
    if (path.includes('/collab/'+id+'/permission')) return {...result,can_write:false};
    return result;
  };
  const native={cloud,token:'test',workspaceId:ws,databaseId:db};
  const state=await readNativeDatabase(native),revision=state.revision;state.doc.destroy();
  await assert.rejects(prepareManagedFieldDataRemoval(native,'price',revision),{code:'PERMISSION_DENIED'});
  assert.equal(f.writes(),0);
});

test('rejects oversized or inconsistent populated field backups before writing',async t=>{
  const f=fixture();t.after(f.close);
  const id='12345678-1234-4234-8234-123456789111';f.addRow(id,'نام',12);
  f.docs.get(db).data.get('views').get(view).get('field_orders').push([{id:'title'},{id:'price'}]);
  const native={cloud:f.cloud,token:'test',workspaceId:ws,databaseId:db};
  const state=await readNativeDatabase(native),revision=state.revision;state.doc.destroy();
  const cell=f.rowDocs.get(id).getMap('data').get('data').get('cells').get('price');
  cell.set('field_type',0);
  await assert.rejects(prepareManagedFieldDataRemoval(native,'price',revision),{code:'VERSION_CONFLICT'});
  cell.set('field_type',1);
  const orders=f.docs.get(db).data.get('views').get(view).get('row_orders');
  for (let index=0;index<50;index++) {
    const extra='22345678-1234-4234-8234-'+String(index).padStart(12,'0');
    orders.push([{id:extra,is_deleted:true}]);
  }
  const updated=await readNativeDatabase(native),updatedRevision=updated.revision;updated.doc.destroy();
  await assert.rejects(prepareManagedFieldDataRemoval(native,'price',updatedRevision),{code:'LIMIT_EXCEEDED'});
  assert.equal(f.writes(),0);
});

test('converts text and URL cells with a reversible journal and protects subsequent edits',async t=>{
  const f=fixture();t.after(f.close);
  const ids=['12345678-1234-4234-8234-123456789111','12345678-1234-4234-8234-123456789112'];
  for (const id of ids) {
    f.addRow(id,'نام','https://example.com/'+id.slice(-3));
    f.rowDocs.get(id).getMap('data').get('data').get('cells').get('price').set('field_type',0);
  }
  const field=f.docs.get(db).data.get('fields').get('price');field.set('ty',0);
  f.docs.get(db).data.get('views').get(view).get('field_orders').push([{id:'title'},{id:'price'}]);
  let interrupt=false;
  const cloud=async(path,token,options)=>{
    const result=await f.cloud(path,token,options);
    if (interrupt && options?.body?.collab_type===4) {interrupt=false;throw Error('lost response');}
    return result;
  };
  const native={cloud,token:'test',userId:'test',workspaceId:ws,databaseId:db};
  const revision=async()=>{const state=await readNativeDatabase(native);try{return state.revision;}finally{state.doc.destroy();}};
  const cell=id=>f.rowDocs.get(id).getMap('data').get('data').get('cells').get('price');
  const initial=await revision();
  await assert.rejects(prepareManagedFieldConversion(native,'price','url','checkbox',initial),{code:'UNSUPPORTED_CAPABILITY'});
  cell(ids[0]).set('data','not a URL');
  await assert.rejects(prepareManagedFieldConversion(native,'price','text','url',initial),
    error=>error.details?.reason==='field_conversion_value');
  cell(ids[0]).set('data','https://example.com/111');
  const prepared=await prepareManagedFieldConversion(native,'price','text','url',initial);
  assert.equal(prepared.dataRows,2);
  const backup={field_id:'price',property:'قیمت',field_type:'text',snapshot:prepared.snapshot};
  interrupt=true;
  await assert.rejects(applyManagedFieldConversion(native,backup,initial,prepared.dataRevision),/lost response/);
  assert.equal(f.docs.get(db).data.get('fields').get('price').get('ty'),6);
  const partial=await prepareManagedFieldConversionRestore(native,backup,await revision());
  cell(ids[1]).set('data','user edit');
  await assert.rejects(restoreManagedFieldConversion(native,backup,partial.revision,partial.dataRevision),{code:'VERSION_CONFLICT'});
  assert.equal(cell(ids[1]).get('data'),'user edit');
  cell(ids[1]).set('data','https://example.com/112');
  const rollback=await prepareManagedFieldConversionRestore(native,backup,await revision());
  await restoreManagedFieldConversion(native,backup,rollback.revision,rollback.dataRevision);
  assert.equal(f.docs.get(db).data.get('fields').get('price').get('ty'),0);
  for (const id of ids) assert.equal(cell(id).get('field_type'),0);
  const next=await prepareManagedFieldConversion(native,'price','text','url',await revision());
  const nextBackup={...backup,snapshot:next.snapshot};
  cell(ids[0]).set('data','https://example.com/changed');
  await assert.rejects(applyManagedFieldConversion(native,nextBackup,await revision(),next.dataRevision),{code:'VERSION_CONFLICT'});
  cell(ids[0]).set('data','https://example.com/111');
  await applyManagedFieldConversion(native,nextBackup,await revision(),next.dataRevision);
  assert.equal(f.docs.get(db).data.get('fields').get('price').get('ty'),6);
  for (const id of ids) assert.equal(cell(id).get('field_type'),6);
  const reverse=await prepareManagedFieldConversion(native,'price','url','text',await revision());
  await applyManagedFieldConversion(native,{...backup,field_type:'url',snapshot:reverse.snapshot},await revision(),reverse.dataRevision);
  assert.equal(f.docs.get(db).data.get('fields').get('price').get('ty'),0);
  for (const id of ids) assert.equal(cell(id).get('field_type'),0);
  const sorts=f.docs.get(db).data.get('views').get(view).get('sorts');
  sorts.push([{field_id:'price'}]);
  await assert.rejects(prepareManagedFieldConversion(native,'price','text','url',await revision()),{code:'VALIDATION_ERROR'});
});

test('converts decimal and checkbox values with explicit validation and reversible backups',async t=>{
  const cases=[
    {from:'text',to:'number',sourceType:0,targetType:1,values:['-۱۲٫۵۰','٠٫٢٥'],expected:['-12.50','0.25'],
      invalid:['1,200','01','1e3','NaN','79228162514264337593543950336','0.'+'1'.repeat(29)],reason:'field_conversion_number'},
    {from:'number',to:'text',sourceType:1,targetType:0,values:['-12.50','0'],expected:['-12.50','0'],
      invalid:['invalid'],reason:'field_conversion_number'},
    {from:'text',to:'checkbox',sourceType:0,targetType:5,values:['Yes','No'],expected:['Yes','No'],
      invalid:['yes','true','بله'],reason:'field_conversion_checkbox'},
    {from:'checkbox',to:'text',sourceType:5,targetType:0,values:[true,'No'],expected:['Yes','No'],
      invalid:['unknown',2],reason:'field_conversion_checkbox'},
  ];
  for (const example of cases) await t.test(example.from+' to '+example.to,async t=>{
    const f=fixture();t.after(f.close);
    const ids=['12345678-1234-4234-8234-123456789111','12345678-1234-4234-8234-123456789112'];
    const field=f.docs.get(db).data.get('fields').get('price');field.set('ty',example.sourceType);
    for (const [index,id] of ids.entries()) {
      f.addRow(id,'نام',example.values[index]);
      f.rowDocs.get(id).getMap('data').get('data').get('cells').get('price').set('field_type',example.sourceType);
    }
    const cell=id=>f.rowDocs.get(id).getMap('data').get('data').get('cells').get('price');
    const native={cloud:f.cloud,token:'test',userId:'test',workspaceId:ws,databaseId:db};
    const revision=async()=>{const state=await readNativeDatabase(native);try{return state.revision;}finally{state.doc.destroy();}};
    const initial=await revision();
    for (const invalid of example.invalid) {
      cell(ids[0]).set('data',invalid);
      await assert.rejects(prepareManagedFieldConversion(native,'price',example.from,example.to,initial),
        error=>error.details?.reason===example.reason);
    }
    cell(ids[0]).set('data',example.values[0]);
    const prepared=await prepareManagedFieldConversion(native,'price',example.from,example.to,initial);
    const backup={field_id:'price',property:'قیمت',field_type:example.from,snapshot:prepared.snapshot};
    await applyManagedFieldConversion(native,backup,initial,prepared.dataRevision);
    const currentField=()=>f.docs.get(db).data.get('fields').get('price');
    assert.equal(currentField().get('ty'),example.targetType);
    if (example.targetType===1) assert.equal(currentField().get('type_option').get('1').get('format'),0);
    for (const [index,id] of ids.entries()) {
      assert.equal(cell(id).get('field_type'),example.targetType);
      assert.equal(cell(id).get('data'),example.expected[index]);
    }
    const rollback=await prepareManagedFieldConversionRestore(native,backup,await revision());
    await restoreManagedFieldConversion(native,backup,rollback.revision,rollback.dataRevision);
    assert.equal(currentField().get('ty'),example.sourceType);
    for (const [index,id] of ids.entries()) assert.equal(cell(id).get('data'),example.values[index]);
  });
});

test('previews, deletes and restores a simple field without deleting row cells', async (t) => {
  const f = fixture(); t.after(f.close);
  const rowId = '12345678-1234-4234-8234-123456789111';
  f.addRow(rowId, 'صندلی', 12);
  const data = f.docs.get(db).data, viewData = data.get('views').get(view);
  viewData.get('field_orders').push([{ id: 'title' }, { id: 'price' }]);
  const setting = new Y.Map(); setting.set('visibility', 1); viewData.get('field_settings').set('price', setting);
  const storage = {}, context = { ...f.context, store: { update: async (fn) => fn(storage) } };
  const run = (name, args) => executeExtended(name, args, context);
  const previewArgs = { operation: 'delete_database_field', database_id: db, field_id: 'price' };
  const sorts = viewData.get('sorts'), sort = new Y.Map(); sort.set('field_id', 'price'); sorts.push([sort]);
  await assert.rejects(run('preview_changes', previewArgs), (e) => e.code === 'VALIDATION_ERROR');
  sorts.delete(0, 1);
  const preview = await run('preview_changes', previewArgs);
  assert.equal(preview.field.id, 'price'); assert.equal(f.writes(), 0);
  const args = { preview_id: preview.preview_id, confirm: true, idempotency_key: 'delete-field-001' };
  const deletion = await runAudited('delete_database_field', args, context, () => run('delete_database_field', args));
  assert.equal(data.get('fields').has('price'), false);
  assert.equal(f.rowDocs.get(rowId).getMap('data').get('data').get('cells').get('price').get('data'), 12);
  const result = await run('rollback_changes', { operation_id: deletion.operationId, confirm: true, idempotency_key: 'restore-field-001' });
  assert.equal(result.restored, true);
  assert.equal(data.get('fields').get('price').get('name'), 'قیمت');
  assert.deepEqual(viewData.get('field_orders').toArray().map((entry) => entry.id), ['title', 'price']);
  assert.equal(viewData.get('field_settings').get('price').get('visibility'), 1);
});

test('deletes and restores one-way relations while protecting reciprocal and formula dependencies', async (t) => {
  const f = fixture(); t.after(f.close);
  const data = f.docs.get(db).data, viewData = data.get('views').get(view);
  viewData.get('field_orders').push([{ id: 'title' }, { id: 'price' }]);
  const storage = {}, context = { ...f.context, store: { update: async (fn) => fn(storage) } };
  const native = { cloud: f.cloud, token: 'test', workspaceId: ws, databaseId: db };
  const revision = async () => { const s = await readNativeDatabase(native); try { return s.revision; } finally { s.doc.destroy(); } };
  const relation = await executeExtended('create_relation_field', { database_id: db, name: 'کالا',
    target_database_id: target, expected_revision: await revision(), idempotency_key: 'one-way-1' }, context);
  const formula = await executeExtended('create_formula_field', { database_id: db, name: 'جمع',
    expression: 'prop("قیمت") + 1', expected_revision: await revision(), idempotency_key: 'formula-dependency-1' }, context);
  const preview = (field_id) => executeExtended('preview_changes', { operation: 'delete_database_field', database_id: db, field_id }, context);
  await assert.rejects(preview('price'), (e) => e.code === 'VALIDATION_ERROR');
  const plan = await preview(relation.field_id);
  const args = { preview_id: plan.preview_id, confirm: true, idempotency_key: 'delete-one-way-1' };
  const deletion = await runAudited('delete_database_field', args, context, () => executeExtended('delete_database_field', args, context));
  assert.equal(data.get('fields').has(relation.field_id), false);
  const restricted = { ...context, cloud: async (path, token, options) => {
    if (path.includes('/collab/' + target + '/permission')) return { object_id: target, collab_type: 1, can_read: false };
    return f.cloud(path, token, options);
  } };
  await assert.rejects(executeExtended('rollback_changes', { operation_id: deletion.operationId, confirm: true,
    idempotency_key: 'restore-denied-1' }, restricted), (e) => e.code === 'PERMISSION_DENIED');
  await executeExtended('rollback_changes', { operation_id: deletion.operationId, confirm: true, idempotency_key: 'restore-one-way-1' }, context);
  assert.equal(data.get('fields').get(relation.field_id).get('ty'), 10);
  const twoWay = await executeExtended('create_relation_field', { database_id: db, name: 'دوطرفه', target_database_id: target,
    two_way: true, expected_revision: await revision(), idempotency_key: 'two-way-protect-1' }, context);
  await assert.rejects(executeExtended('preview_changes', { operation: 'delete_database_field', database_id: db,
    field_id: twoWay.field_id }, restricted), (e) => e.code === 'PERMISSION_DENIED');
  assert.ok(data.get('fields').has(formula.field_id));
});

test('deletes and restores cross-database reciprocal fields with permission checks', async (t) => {
  const f = fixture(); t.after(f.close);
  for (const [id, vid] of [[db, view], [target, parent]]) {
    f.docs.get(id).data.get('views').get(vid).get('field_orders').push([{ id: 'title' }, { id: 'price' }]);
  }
  const storage = {}, context = { ...f.context, store: { update: async (fn) => fn(storage) } };
  const run = (name, args, ctx = context) => executeExtended(name, args, ctx);
  const state = await readNativeDatabase({ ...context, databaseId: db });
  const revision = state.revision; state.doc.destroy();
  const pair = await run('create_relation_field', { database_id: db, name: 'کالا', target_database_id: target,
    reciprocal_name: 'فاکتورها', two_way: true, expected_revision: revision, idempotency_key: 'cross-create-1' });
  const source = f.docs.get(db).data, destination = f.docs.get(target).data;
  const orders = (data, id) => data.get('views').get(id).get('field_orders').toArray().map((entry) => entry.id);
  const before = [orders(source, view), orders(destination, parent)];
  const preview = await run('preview_changes', { operation: 'delete_database_field', database_id: db, field_id: pair.field_id });
  assert.equal(preview.reciprocal_field_id, pair.reciprocal_field_id);
  const args = { preview_id: preview.preview_id, confirm: true, idempotency_key: 'cross-delete-1' };
  const deleted = await runAudited('delete_database_field', args, context, () => run('delete_database_field', args));
  assert.equal(source.get('fields').has(pair.field_id), false);
  assert.equal(destination.get('fields').has(pair.reciprocal_field_id), false);
  const restricted = { ...context, cloud: async (path, token, options) => {
    if (path.includes('/collab/' + target + '/permission')) return { object_id: target, collab_type: 1, can_read: true, can_write: false };
    return f.cloud(path, token, options);
  } };
  const rollback = { operation_id: deleted.operationId, confirm: true, idempotency_key: 'cross-restore-1' };
  await assert.rejects(run('rollback_changes', rollback, restricted), (e) => e.code === 'PERMISSION_DENIED');
  await assert.rejects(runAudited('delete_database_field', args, restricted, () => assert.fail('must not execute')),
    (e) => e.code === 'PERMISSION_DENIED');
  await run('rollback_changes', rollback);
  assert.deepEqual([orders(source, view), orders(destination, parent)], before);
  assert.equal(source.get('fields').has(pair.field_id), true);
  assert.equal(destination.get('fields').has(pair.reciprocal_field_id), true);
});

test('compensates a cross-relation deletion on a target revision conflict', async (t) => {
  const f = fixture(); t.after(f.close);
  for (const [id, vid] of [[db, view], [target, parent]]) {
    f.docs.get(id).data.get('views').get(vid).get('field_orders').push([{ id: 'title' }, { id: 'price' }]);
  }
  const storage = {}, context = { ...f.context, store: { update: async (fn) => fn(storage) } };
  const state = await readNativeDatabase({ ...context, databaseId: db });
  const revision = state.revision; state.doc.destroy();
  const pair = await executeExtended('create_relation_field', { database_id: db, name: 'کالا', target_database_id: target,
    reciprocal_name: 'فاکتورها', two_way: true, expected_revision: revision, idempotency_key: 'cross-create-2' }, context);
  const preview = await executeExtended('preview_changes', { operation: 'delete_database_field', database_id: db, field_id: pair.field_id }, context);
  let changed = false;
  const concurrent = { ...context, cloud: async (path, token, options) => {
    const result = await f.cloud(path, token, options);
    if (!changed && path.endsWith('/' + db + '/web-update')) {
      changed = true; f.docs.get(target).data.set('concurrent_change', true);
    }
    return result;
  } };
  const args = { preview_id: preview.preview_id, confirm: true, idempotency_key: 'cross-delete-conflict' };
  await assert.rejects(runAudited('delete_database_field', args, concurrent,
    () => executeExtended('delete_database_field', args, concurrent)), (e) => e.code === 'VERSION_CONFLICT');
  assert.equal(f.docs.get(db).data.get('fields').has(pair.field_id), true);
  assert.equal(f.docs.get(target).data.get('fields').has(pair.reciprocal_field_id), true);
  assert.equal(Object.values(storage.operations)[0].pairedFieldRecovery.stage, 'source_restored');
});

test('keeps recovery information when a cross-relation write has an unknown outcome', async (t) => {
  const f = fixture(); t.after(f.close);
  for (const [id, vid] of [[db, view], [target, parent]]) {
    f.docs.get(id).data.get('views').get(vid).get('field_orders').push([{ id: 'title' }, { id: 'price' }]);
  }
  const storage = {}, context = { ...f.context, store: { update: async (fn) => fn(storage) } };
  const state = await readNativeDatabase({ ...context, databaseId: db });
  const revision = state.revision; state.doc.destroy();
  const pair = await executeExtended('create_relation_field', { database_id: db, name: 'کالا', target_database_id: target,
    reciprocal_name: 'فاکتورها', two_way: true, expected_revision: revision, idempotency_key: 'cross-create-3' }, context);
  const preview = await executeExtended('preview_changes', { operation: 'delete_database_field', database_id: db, field_id: pair.field_id }, context);
  const interrupted = { ...context, cloud: async (path, token, options) => {
    const result = await f.cloud(path, token, options);
    if (path.endsWith('/' + target + '/web-update')) throw Error('connection lost after write');
    return result;
  } };
  const args = { preview_id: preview.preview_id, confirm: true, idempotency_key: 'cross-delete-unknown' };
  await assert.rejects(runAudited('delete_database_field', args, interrupted,
    () => executeExtended('delete_database_field', args, interrupted)), (e) => e.code === 'PARTIAL_FAILURE');
  const operation = Object.values(storage.operations)[0];
  assert.equal(operation.status, 'unknown');
  assert.equal(operation.pairedFieldRecovery.stage, 'source_deleted');
  assert.ok(operation.pairedFieldRecovery.firstSnapshot && operation.pairedFieldRecovery.secondSnapshot);
  assert.equal(f.docs.get(db).data.get('fields').has(pair.field_id), false);
  assert.equal(f.docs.get(target).data.get('fields').has(pair.reciprocal_field_id), false);
  await assert.rejects(runAudited('delete_database_field', args, interrupted, () => assert.fail('must not retry')),
    (e) => e.code === 'VERSION_CONFLICT');
});

test('deletes and restores both self-relation fields in one database update', async (t) => {
  const f = fixture(); t.after(f.close);
  const data = f.docs.get(db).data, viewData = data.get('views').get(view);
  viewData.get('field_orders').push([{ id: 'title' }, { id: 'price' }]);
  const storage = {}, context = { ...f.context, store: { update: async (fn) => fn(storage) } };
  const native = { cloud: f.cloud, token: 'test', workspaceId: ws, databaseId: db };
  const state = await readNativeDatabase(native);
  const revision = state.revision; state.doc.destroy();
  const relation = await executeExtended('create_relation_field', { database_id: db, name: 'والد', reciprocal_name: 'فرزند',
    target_database_id: db, two_way: true, expected_revision: revision, idempotency_key: 'self-pair-create-1' }, context);
  const before = viewData.get('field_orders').toArray().map((entry) => entry.id);
  const plan = await executeExtended('preview_changes', { operation: 'delete_database_field', database_id: db, field_id: relation.field_id }, context);
  assert.equal(plan.reciprocal_field_id, relation.reciprocal_field_id);
  const args = { preview_id: plan.preview_id, confirm: true, idempotency_key: 'self-pair-delete-1' };
  const writes = f.writes();
  const deleted = await runAudited('delete_database_field', args, context, () => executeExtended('delete_database_field', args, context));
  assert.equal(f.writes(), writes + 1);
  assert.equal(data.get('fields').has(relation.field_id), false);
  assert.equal(data.get('fields').has(relation.reciprocal_field_id), false);
  await executeExtended('rollback_changes', { operation_id: deleted.operationId, confirm: true, idempotency_key: 'self-pair-restore-1' }, context);
  assert.deepEqual(viewData.get('field_orders').toArray().map((entry) => entry.id), before);
  assert.equal(data.get('fields').get(relation.field_id).get('ty'), 10);
  assert.equal(data.get('fields').get(relation.reciprocal_field_id).get('ty'), 10);
});

test('stores dashboard filters with per-source fields, versions and select option names', async (t) => {
  const f = fixture(); t.after(f.close);
  for (const [databaseId, prefix] of [[db, 'a'], [target, 'b']]) {
    const fields = f.docs.get(databaseId).data.get('fields');
    const field = new Y.Map(), options = new Y.Map(), typeOptions = new Y.Map();
    fields.set('status', field);
    field.set('id', 'status'); field.set('name', 'وضعیت'); field.set('ty', 3);
    field.set('type_option', typeOptions); typeOptions.set('3', options);
    options.set('content', JSON.stringify({ options: [{ id: prefix + '1', name: 'باز' }] }));
  }
  const run = (name, args, context = f.context) => executeExtended(name, args, context);
  await run('create_dashboard', { database_id: db, view_id: view, name: 'داشبورد',
    widgets: [{ database_id: db, view_id: view }, { database_id: target, view_id: parent }],
    idempotency_key: 'filters-create-001' });
  const baseArgs = { database_id: db, view_id: dashboard };
  const snapshot = () => run('get_dashboard', baseArgs);
  const targets = [{ database_id: db, field_id: 'status' }, { database_id: target, field_id: 'status' }];
  const filter = { name: 'وضعیت', condition: 'equals', option_names: ['باز'], targets };
  let state = await snapshot();
  await run('set_dashboard_filters', { ...baseArgs, expected_revision: state.revision,
    filters: [filter], idempotency_key: 'filters-set-001' });
  state = await snapshot();
  const stored = state.filters[0];
  assert.equal(stored.ty, 3); assert.equal(stored.condition, 0); assert.equal(stored.content, 'a1');
  assert.deepEqual(stored.option_names, ['باز']);
  assert.deepEqual(stored.targets, { [db]: 'status', [target]: 'status' });
  assert.deepEqual(stored.target_order, [db, target]);
  const settings = f.docs.get(db).data.get('views').get(dashboard).get('layout_settings').get('9');
  settings.set('global_filters', [{ ...stored, future_key: 'keep' }]);
  state = await snapshot();
  await run('set_dashboard_filters', { ...baseArgs, expected_revision: state.revision,
    filters: [{ ...filter, id: stored.id, name: 'وضعیت سفارش' },
      { name: 'قیمت', condition: 'greater_than', value: '10.5',
        targets: [{ database_id: db, field_id: 'price' }, { database_id: target, field_id: 'price' }] }],
    idempotency_key: 'filters-set-002' });
  state = await snapshot();
  assert.equal(state.filters[0].future_key, 'keep');
  assert.equal(state.filters[1].ty, 1); assert.equal(state.filters[1].condition, 2);
  const args = { ...baseArgs, expected_revision: state.revision, idempotency_key: 'filters-invalid-001' };
  await assert.rejects(run('set_dashboard_filters', { ...args, filters: [{ ...filter, option_names: ['ناموجود'] }] }),
    (e) => e.code === 'VALIDATION_ERROR');
  await assert.rejects(run('set_dashboard_filters', { ...args, filters: [{ ...filter,
    targets: [targets[0], { database_id: target, field_id: 'price' }] }] }), (e) => e.code === 'INVALID_FIELD_TYPE');
  await assert.rejects(run('set_dashboard_filters', { ...args, filters: [{ name: 'قیمت', condition: 'greater_than',
    value: 'NaN', targets: [{ database_id: db, field_id: 'price' }] }] }), (e) => e.code === 'VALIDATION_ERROR');
  await assert.rejects(run('set_dashboard_filters', { ...args, expected_revision: '0'.repeat(64), filters: [] }),
    (e) => e.code === 'VERSION_CONFLICT');
  await assert.rejects(run('remove_dashboard_widget', { ...baseArgs, widget_id: state.rows[1].widgets[0].id,
    expected_revision: state.revision, idempotency_key: 'filters-remove-001' }), (e) => e.code === 'VALIDATION_ERROR');
  const deniedCloud = async (path, token, options) => path.includes('/collab/' + target + '/permission')
    ? { object_id: target, collab_type: 1, can_read: false } : f.cloud(path, token, options);
  await assert.rejects(run('set_dashboard_filters', { ...args, filters: [filter],
    idempotency_key: 'filters-denied-001' }, { ...f.context, cloud: deniedCloud }), (e) => e.code === 'PERMISSION_DENIED');
  await run('set_dashboard_filters', { ...baseArgs, expected_revision: state.revision, filters: [],
    idempotency_key: 'filters-clear-001' });
  assert.deepEqual((await snapshot()).filters, []);
});

test('creates chart settings compatible with web and queries typed rows', async (t) => {
  const f = fixture(); t.after(f.close);
  const run = (name, args) => executeExtended(name, args, f.context);
  const config = { chart_type: 'bar', aggregation: 'sum', x_field_id: 'title', y_field_id: 'price' };
  await assert.rejects(run('create_chart', { database_id: db, view_id: view, name: 'نمودار',
    chart: { ...config, y_field_id: 'title' }, idempotency_key: 'invalid-chart-001' }), (e) => e.code === 'VALIDATION_ERROR');
  assert.equal(f.writes(), 0);
  const created = await run('create_chart', { database_id: db, view_id: view, name: 'نمودار',
    chart: config, idempotency_key: 'create-chart-001' });
  const native = await readNativeDatabase({ cloud: f.cloud, token: 'test', workspaceId: ws, databaseId: db });
  try {
    const raw = native.database.get('views').get(created.view_id).get('layout_settings').get('3');
    assert.equal(raw.get('chart_type'), 0n);
    assert.equal(raw.get('aggregation_type_pb'), 1n);
    assert.equal(raw.get('chartType'), 0);
  } finally { native.doc.destroy(); }
  f.addRow('12345678-1234-4234-8234-123456789001', 'الف', '10');
  f.addRow('12345678-1234-4234-8234-123456789002', 'الف', '20');
  f.addRow('12345678-1234-4234-8234-123456789003', 'ب', null);
  const args = { database_id: db, view_id: created.view_id };
  await assert.rejects(run('get_chart_number_colors', args), e => e.code === 'INVALID_FIELD_TYPE');
  let result = await run('query_chart_data', args);
  assert.deepEqual(result.groups.map((g) => [g.label, g.value]), [['الف', 30], ['ب', 0]]);
  await run('update_chart', { ...args, chart: { ...config, aggregation: 'average' },
    expected_revision: result.revision, idempotency_key: 'update-chart-001' });
  result = await run('query_chart_data', args);
  assert.deepEqual(result.groups.map((g) => [g.label, g.value]), [['الف', 15], ['ب', null]]);
  await assert.rejects(run('update_chart', { ...args, chart: config, expected_revision: created.revision,
    idempotency_key: 'stale-chart-001' }), (e) => e.code === 'VERSION_CONFLICT');
  await run('update_chart', { ...args, chart: { chart_type: 'number', aggregation: 'count' },
    expected_revision: result.revision, idempotency_key: 'number-chart-001' });
  result = await run('query_chart_data', args);
  assert.equal(result.groups[0].value, 3);
  const setting = f.docs.get(db).data.get('views').get(created.view_id).get('layout_settings').get('3');
  setting.set('number_conditional_color', { enabled: false, future_key: 'keep', rules: [
    { id: 'ncr:existing', operator: 'gt', value: 1, color: 'red', future_rule: true },
  ] });
  let colors = await run('get_chart_number_colors', args);
  const colorArgs = { ...args, expected_revision: colors.revision, color: 'green', enabled: true, else_color: 'gray',
    rules: [{ id: 'ncr:existing', operator: 'gte', value: 2, color: 'blue' }, { operator: 'lt', value: 0, color: 'red' }],
    idempotency_key: 'chart-colors-001' };
  await assert.rejects(run('set_chart_number_colors', { ...colorArgs, expected_revision: '0'.repeat(64) }), e => e.code === 'VERSION_CONFLICT');
  await assert.rejects(run('set_chart_number_colors', { ...colorArgs, rules: [colorArgs.rules[0], colorArgs.rules[0]] }), e => e.code === 'VALIDATION_ERROR');
  await run('set_chart_number_colors', colorArgs);
  colors = await run('get_chart_number_colors', args);
  assert.equal(colors.color, 'green'); assert.equal(colors.conditional.else_color, 'gray');
  assert.equal(colors.conditional.future_key, 'keep'); assert.equal(colors.conditional.rules[0].future_rule, true);
  assert.match(colors.conditional.rules[1].id, /^ncr:/);
  const filters = new Y.Array();
  f.docs.get(db).data.get('views').get(created.view_id).set('filters', filters);
  filters.push([{ id: 'filter' }]);
  await assert.rejects(run('query_chart_data', args), (e) => e.code === 'UNSUPPORTED_CAPABILITY');
});

test('resumes a partially created reciprocal relation without duplicating fields', async (t) => {
  const f = fixture(); t.after(f.close);
  const operations = {};
  f.context.store = {
    async update(fn) { return fn({ operations }); },
    async read(fn) { return fn({ operations }); },
  };
  let fail = true;
  f.context.cloud = async (path, token, options = {}) => {
    if (fail && path.endsWith('/' + db + '/web-update')) { fail = false; throw Error('connection failed'); }
    return f.cloud(path, token, options);
  };
  const revision = async (id) => {
    const s = await readNativeDatabase({ ...f.context, databaseId: id });
    try { return s.revision; } finally { s.doc.destroy(); }
  };
  const args = { database_id: db, target_database_id: target, name: 'پروژه', reciprocal_name: 'تسک‌ها',
    two_way: true, expected_revision: await revision(db), idempotency_key: 'recover-relation-1' };
  let partial;
  try { await runAudited('create_relation_field', args, f.context, () => executeExtended('create_relation_field', args, f.context)); }
  catch (error) { partial = error; }
  assert.equal(partial?.code, 'PARTIAL_FAILURE');
  const resume = { operation_id: partial.details.operation_id, expected_revision: await revision(db),
    target_expected_revision: await revision(target), idempotency_key: 'resume-relation-1' };
  const result = await runAudited('resume_mcp_operation', resume, f.context, () => executeExtended('resume_mcp_operation', resume, f.context));
  assert.equal(result.data.field_id, partial.details.field_id);
  for (const [id, fieldId] of [[db, partial.details.field_id], [target, partial.details.reciprocal_field_id]]) {
    const s = await readNativeDatabase({ ...f.context, databaseId: id });
    try { assert.equal(describeNativeFields(s).filter((field) => field.id === fieldId).length, 1); }
    finally { s.doc.destroy(); }
  }
  const replay = await runAudited('create_relation_field', args, f.context, () => { throw Error('must replay'); });
  assert.equal(replay.replayed, true);
});

test('resumes a dashboard using the existing view after a failed configuration', async (t) => {
  const f = fixture(); t.after(f.close);
  const operations = {};
  f.context.store = { async update(fn) { return fn({ operations }); }, async read(fn) { return fn({ operations }); } };
  let fail = true;
  f.context.cloud = async (path, token, options = {}) => {
    if (fail && path.endsWith('/' + db + '/web-update')) { fail = false; throw Error('connection failed'); }
    return f.cloud(path, token, options);
  };
  const args = { database_id: db, view_id: view, name: 'جدول', idempotency_key: 'recover-dashboard-1' };
  let partial;
  try { await runAudited('create_dashboard', args, f.context, () => executeExtended('create_dashboard', args, f.context)); }
  catch (error) { partial = error; }
  assert.equal(partial?.code, 'PARTIAL_FAILURE');
  const state = await readNativeDatabase({ ...f.context, databaseId: db });
  const revision = state.revision; state.doc.destroy();
  const resume = { operation_id: partial.details.operation_id, expected_revision: revision, idempotency_key: 'resume-dashboard-1' };
  await assert.rejects(executeExtended('resume_mcp_operation', resume, { ...f.context, userId: 'other' }), (e) => e.code === 'RESOURCE_NOT_FOUND');
  const result = await runAudited('resume_mcp_operation', resume, f.context, () => executeExtended('resume_mcp_operation', resume, f.context));
  assert.equal(result.data.view_id, dashboard);
  const info = await executeExtended('get_dashboard', { database_id: db, view_id: dashboard }, f.context);
  assert.equal(info.rows[0].widgets[0].view_id, view);
});

test('evaluates a formula over authorized relation titles and rejects denied targets', async (t) => {
  const f = fixture(); t.after(f.close);
  const sourceRow = '12345678-1234-4234-8234-123456789111';
  const targetRow = '12345678-1234-4234-8234-123456789222';
  f.docs.get(target).data.get('fields').get('title').set('is_primary', true);
  f.addRow(sourceRow, 'فاکتور', '1');
  f.addRow(targetRow, 'کالا', '2', target);
  async function revision() {
    const s = await readNativeDatabase({ ...f.context, databaseId: db });
    try { return s.revision; } finally { s.doc.destroy(); }
  }
  const relation = await executeExtended('create_relation_field', { database_id: db, target_database_id: target,
    name: 'کالاها', expected_revision: await revision(), idempotency_key: 'formula-relation-1' }, f.context);
  const cell = new Y.Map(), ids = new Y.Array();
  f.rowDocs.get(sourceRow).getMap('data').get('data').get('cells').set(relation.field_id, cell);
  cell.set('field_type', 10); cell.set('data', ids); ids.push([targetRow]);
  const formula = await executeExtended('create_formula_field', { database_id: db, name: 'تعداد کالا',
    expression: 'length(prop("کالاها"))', expected_revision: await revision(), idempotency_key: 'formula-relation-2' }, f.context);
  const args = { database_id: db, row_id: sourceRow, field_id: formula.field_id };
  const result = await executeExtended('get_computed_field_value', args, f.context);
  assert.equal(result.value.value, 1);
  const snapshot = await executeExtended('recalculate_database', { database_id: db, field_ids: [formula.field_id] }, f.context);
  assert.equal(snapshot.rows[0].values[formula.field_id].value, 1);
  assert.equal(snapshot.calculation, 'mcp_read_time');
  const preview = await executeExtended('preview_formula', { database_id: db, expression: 'count([1, 2])', values: {} }, f.context);
  assert.equal(preview.value.value, 2);
  const cloud = f.context.cloud;
  f.context.cloud = async (path, token, options) => {
    if (path.includes('/' + target + '/permission')) return { object_id: target, collab_type: 1, can_read: false };
    return cloud(path, token, options);
  };
  await assert.rejects(executeExtended('get_computed_field_value', args, f.context), (e) => e.code === 'PERMISSION_DENIED');
});

test('repairs a populated self relation and backfills the reciprocal field', async (t) => {
  const f = fixture(); t.after(f.close);
  const a = '12345678-1234-4234-8234-123456789111';
  const b = '12345678-1234-4234-8234-123456789222';
  f.addRow(a, 'فرزند', '1'); f.addRow(b, 'والد', '2');
  const native = { cloud: f.cloud, token: 'test', workspaceId: ws, databaseId: db };
  const revision = async () => { const s = await readNativeDatabase(native); try { return s.revision; } finally { s.doc.destroy(); } };
  const relation = await executeExtended('create_relation_field', { database_id: db, name: 'والد',
    target_database_id: db, expected_revision: await revision(), idempotency_key: 'self-forward-1' }, f.context);
  const cells = f.rowDocs.get(a).getMap('data').get('data').get('cells');
  const cell = new Y.Map(), ids = new Y.Array();
  cell.set('field_type', 10); cell.set('data', ids); ids.push([b]); cells.set(relation.field_id, cell);
  const result = await executeExtended('repair_self_relation', { database_id: db, field_id: relation.field_id,
    reciprocal_name: 'زیرتسک‌ها', hierarchical: true, expected_revision: await revision(),
    idempotency_key: 'self-repair-1' }, f.context);
  const row = await readNativeRow({ ...native, rowId: b });
  try { assert.deepEqual(readNativeRelationIds(row, result.reciprocal_field_id), [a]); }
  finally { row.doc.destroy(); }
  const state = await readNativeDatabase(native);
  try {
    const forward = describeNativeFields(state).find((field) => field.id === relation.field_id);
    assert.equal(forward.options.reciprocal_field_id, result.reciprocal_field_id);
    assert.equal(forward.options.source_limit, 1);
  } finally { state.doc.destroy(); }
});

test('creates a hierarchical subtable and reuses its reciprocal relation', async (t) => {
  const f = fixture(); t.after(f.close);
  const native = { cloud: f.cloud, token: 'test', workspaceId: ws, databaseId: db };
  const before = await readNativeDatabase(native);
  const revision = before.revision; before.doc.destroy();
  const subtable = await executeExtended('create_subtable_field', { database_id: db, target_database_id: db,
    name: 'والد', reciprocal_name: 'زیرتسک‌ها', hierarchical: true, expected_revision: revision,
    idempotency_key: 'hierarchy-subtable-new' }, f.context);
  const saved = await readNativeDatabase(native);
  let fields;
  try { fields = describeNativeFields(saved); } finally { saved.doc.destroy(); }
  const forward = fields.find((field) => field.id === subtable.field_id);
  const reverse = fields.find((field) => field.id === forward.options.reciprocal_field_id);
  assert.equal(reverse.options.reciprocal_field_id, forward.id);
  assert.equal(forward.options.hambaft_hierarchy_role, 'parent');
  assert.equal(reverse.options.hambaft_hierarchy_role, 'children');
  const count = fields.length;
  await executeExtended('set_subtable_relation', { database_id: db, relation_field_id: reverse.id,
    target_database_id: db, hierarchical: true, expected_revision: subtable.revision,
    idempotency_key: 'hierarchy-subtable-reuse' }, f.context);
  const final = await readNativeDatabase(native);
  try {
    assert.equal(describeNativeFields(final).length, count);
    assert.equal(final.database.get('fields').get(reverse.id).get('hambaftRelatedSubtableV1'), db);
  } finally { final.doc.destroy(); }
});

test('converts select options by exact name and preserves IDs, colors and original cells', async t => {
  const options=[{name:'باز',color:'Blue'},{name:'بسته',color:'Green'}];
  const nativeOptions=options.map((option,index)=>({id:['optA','optB'][index],...option}));
  const cases=[
    {from:'text',to:'select',source:0,target:3,values:['باز','بسته'],invalid:['ناموجود','باز, بسته'],expected:['optA','optB']},
    {from:'text',to:'multi_select',source:0,target:4,values:['باز, بسته','بسته'],invalid:['باز, باز','باز, ناموجود'],expected:['optA,optB','optB']},
    {from:'select',to:'text',source:3,target:0,values:['optA','optB'],invalid:['missing','optA,optB'],expected:['باز','بسته']},
    {from:'multi_select',to:'text',source:4,target:0,values:['optA,optB','optB'],invalid:['missing','optA,optA'],expected:['باز, بسته','بسته']},
    {from:'select',to:'multi_select',source:3,target:4,values:['optA','optB'],invalid:['missing'],expected:['optA','optB']},
    {from:'multi_select',to:'select',source:4,target:3,values:['optA','optB'],invalid:['optA,optB','missing'],expected:['optA','optB']},
  ];
  for (const example of cases) await t.test(example.from+' to '+example.to,async t=>{
    const f=fixture();t.after(f.close);
    const ids=['12345678-1234-4234-8234-123456789111','12345678-1234-4234-8234-123456789112'];
    const field=f.docs.get(db).data.get('fields').get('price');field.set('ty',example.source);
    if ([3,4].includes(example.source)) {
      const option=new Y.Map();option.set('content',JSON.stringify({disable_color:false,options:nativeOptions}));
      field.get('type_option').set(String(example.source),option);
    }
    for (const [index,id] of ids.entries()) {
      f.addRow(id,'نام',example.values[index]);
      f.rowDocs.get(id).getMap('data').get('data').get('cells').get('price').set('field_type',example.source);
    }
    const cell=id=>f.rowDocs.get(id).getMap('data').get('data').get('cells').get('price');
    const native={cloud:f.cloud,token:'test',userId:'test',workspaceId:ws,databaseId:db};
    const revision=async()=>{const state=await readNativeDatabase(native);try{return state.revision;}finally{state.doc.destroy();}};
    const initial=await revision(), beforeField=field.toJSON(), beforeCells=ids.map(id=>cell(id).toJSON());
    const property=type=>['select','multi_select'].includes(type) ? {type,options} : {type};
    const properties={source:property(example.from),target:property(example.to)};
    for (const invalid of example.invalid) {
      cell(ids[0]).set('data',invalid);
      await assert.rejects(prepareManagedFieldConversion(native,'price',example.from,example.to,initial,properties),
        error=>error.details?.reason==='field_conversion_select');
    }
    cell(ids[0]).set('data',example.values[0]);
    if ([3,4].includes(example.source) && [3,4].includes(example.target)) {
      await assert.rejects(prepareManagedFieldConversion(native,'price',example.from,example.to,initial,
        {...properties,target:{type:example.to,options:options.slice(0,1)}}),
        error=>error.details?.reason==='field_conversion_select');
      await assert.rejects(prepareManagedFieldConversion(native,'price',example.from,example.to,initial,
        {...properties,target:{type:example.to,options:[{name:'باز',color:'Pink'},options[1]]}}),
        error=>error.details?.reason==='field_conversion_select');
    }
    const prepared=await prepareManagedFieldConversion(native,'price',example.from,example.to,initial,properties);
    const backup={field_id:'price',property:'قیمت',field_type:example.from,snapshot:prepared.snapshot};
    await applyManagedFieldConversion(native,backup,initial,prepared.dataRevision);
    const currentField=()=>f.docs.get(db).data.get('fields').get('price');
    assert.equal(currentField().get('ty'),example.target);
    if ([3,4].includes(example.target)) {
      const selected=JSON.parse(currentField().get('type_option').get(String(example.target)).get('content')).options;
      assert.deepEqual(selected.map(({name,color})=>({name,color})),options);
      if ([3,4].includes(example.source)) assert.deepEqual(selected,nativeOptions);
      else assert.deepEqual(ids.map(id=>cell(id).get('data').split(',').map(optionId=>selected.find(o=>o.id===optionId).name).join(', ')),example.values);
    } else for (const [index,id] of ids.entries()) assert.equal(cell(id).get('data'),example.expected[index]);
    const rollback=await prepareManagedFieldConversionRestore(native,backup,await revision());
    await restoreManagedFieldConversion(native,backup,rollback.revision,rollback.dataRevision);
    assert.deepEqual(currentField().toJSON(),beforeField);
    assert.deepEqual(ids.map(id=>cell(id).toJSON()),beforeCells);
  });
});

test('converts ISO dates and ranges with explicit time and preserves date metadata',async t=>{
  const cases=[
    {from:'text',to:'date',source:0,target:2,values:['2026-12-22','2026-12-22T12:30:00Z / 2026-12-23T13:00:00Z'],
      invalid:['2026-02-30','2026-12-22T12:30:00','2026-12-23 / 2026-12-22','2026-12-22 / 2026-12-23T00:00:00Z']},
    {from:'date',to:'text',source:2,target:0,values:['1797897600','1797942600'],
      invalid:['not-a-date','1797897601']},
  ];
  for (const example of cases) await t.test(example.from+' to '+example.to,async t=>{
    const f=fixture();t.after(f.close);
    const ids=['12345678-1234-4234-8234-123456789111','12345678-1234-4234-8234-123456789112'];
    const field=f.docs.get(db).data.get('fields').get('price');field.set('ty',example.source);
    for (const [index,id] of ids.entries()) {
      f.addRow(id,'نام',example.values[index]);
      const cell=f.rowDocs.get(id).getMap('data').get('data').get('cells').get('price');
      cell.set('field_type',example.source);
      if (example.source===2) {
        cell.set('include_time',index===1);cell.set('is_range',index===1);
        cell.set('end_timestamp',index===1 ? '1797946200' : '');cell.set('reminder_id','');
      }
    }
    const cell=id=>f.rowDocs.get(id).getMap('data').get('data').get('cells').get('price');
    const native={cloud:f.cloud,token:'test',userId:'test',workspaceId:ws,databaseId:db};
    const revision=async()=>{const state=await readNativeDatabase(native);try{return state.revision;}finally{state.doc.destroy();}};
    const initial=await revision(), beforeField=field.toJSON(), beforeCells=ids.map(id=>cell(id).toJSON());
    for (const invalid of example.invalid) {
      cell(ids[0]).set('data',invalid);
      await assert.rejects(prepareManagedFieldConversion(native,'price',example.from,example.to,initial),
        error=>error.details?.reason==='field_conversion_date');
    }
    cell(ids[0]).set('data',example.values[0]);
    if (example.source===2) {
      cell(ids[0]).set('reminder_id','reminder');
      await assert.rejects(prepareManagedFieldConversion(native,'price',example.from,example.to,initial),
        error=>error.details?.reason==='field_conversion_date');
      cell(ids[0]).set('reminder_id','');
    }
    const prepared=await prepareManagedFieldConversion(native,'price',example.from,example.to,initial,
      {source:{type:example.from},target:{type:example.to}});
    const backup={field_id:'price',property:'قیمت',field_type:example.from,snapshot:prepared.snapshot};
    await applyManagedFieldConversion(native,backup,initial,prepared.dataRevision);
    if (example.target===2) {
      assert.equal(cell(ids[0]).get('include_time'),false);
      assert.equal(cell(ids[1]).get('include_time'),true);
      assert.equal(cell(ids[1]).get('is_range'),true);
      assert.equal(cell(ids[1]).get('end_timestamp'),String(Date.parse('2026-12-23T13:00:00Z')/1000));
    } else {
      assert.equal(cell(ids[0]).get('data'),'2026-12-22');
      assert.match(cell(ids[1]).get('data'),/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ \/ \d{4}-/);
      assert.equal(cell(ids[1]).has('end_timestamp'),false);
    }
    const rollback=await prepareManagedFieldConversionRestore(native,backup,await revision());
    await restoreManagedFieldConversion(native,backup,rollback.revision,rollback.dataRevision);
    assert.deepEqual(f.docs.get(db).data.get('fields').get('price').toJSON(),beforeField);
    assert.deepEqual(ids.map(id=>cell(id).toJSON()),beforeCells);
  });
});

test('converts scalar and choice fields with validated values and restores original cells',async t=>{
  const scalars=[
    {type:'number',id:1,values:['12.50','0'],invalid:'NaN',reason:'field_conversion_number'},
    {type:'checkbox',id:5,values:[true,'No'],invalid:'maybe',reason:'field_conversion_checkbox'},
    {type:'url',id:6,values:['https://example.com/a','https://example.com/b'],invalid:'not a URL',reason:'field_conversion_value'},
  ];
  for (const scalar of scalars) for (const choice of [{type:'select',id:3},{type:'multi_select',id:4}]) {
    for (const reverse of [false,true]) await t.test(
      reverse ? choice.type+' to '+scalar.type : scalar.type+' to '+choice.type,async t=>{
        const f=fixture();t.after(f.close);
        const ids=['12345678-1234-4234-8234-123456789111','12345678-1234-4234-8234-123456789112'];
        const names=scalar.type==='checkbox' ? ['Yes','No'] : scalar.values;
        const options=[...names,String(scalar.invalid)].map((name,index)=>({
          id:['optA','optB','optBad'][index],name,color:['Blue','Green','Pink'][index],
        }));
        const from=reverse ? choice : scalar, to=reverse ? scalar : choice;
        const field=f.docs.get(db).data.get('fields').get('price');field.set('ty',from.id);
        if (reverse) {
          const option=new Y.Map();option.set('content',JSON.stringify({disable_color:false,options}));
          field.get('type_option').set(String(from.id),option);
        }
        for (const [index,id] of ids.entries()) {
          f.addRow(id,'نام',reverse ? options[index].id : scalar.values[index]);
          f.rowDocs.get(id).getMap('data').get('data').get('cells').get('price').set('field_type',from.id);
        }
        const cell=id=>f.rowDocs.get(id).getMap('data').get('data').get('cells').get('price');
        const native={cloud:f.cloud,token:'test',userId:'test',workspaceId:ws,databaseId:db};
        const revision=async()=>{const state=await readNativeDatabase(native);try{return state.revision;}finally{state.doc.destroy();}};
        const initial=await revision(), beforeField=field.toJSON(), beforeCells=ids.map(id=>cell(id).toJSON());
        const spec=type=>[choice.type].includes(type) ? {type,options:options.map(({name,color})=>({name,color}))} : {type};
        const properties={source:spec(from.type),target:spec(to.type)};
        cell(ids[0]).set('data',reverse ? 'missing' : scalar.invalid);
        await assert.rejects(prepareManagedFieldConversion(native,'price',from.type,to.type,initial,properties),
          error=>error.details?.reason===(reverse ? 'field_conversion_select' : scalar.reason));
        if (reverse) {
          cell(ids[0]).set('data','optBad');
          await assert.rejects(prepareManagedFieldConversion(native,'price',from.type,to.type,initial,properties),
            error=>error.details?.reason===scalar.reason);
        }
        cell(ids[0]).set('data',reverse ? 'optA' : scalar.values[0]);
        const prepared=await prepareManagedFieldConversion(native,'price',from.type,to.type,initial,properties);
        const backup={field_id:'price',property:'قیمت',field_type:from.type,snapshot:prepared.snapshot};
        await applyManagedFieldConversion(native,backup,initial,prepared.dataRevision);
        const current=f.docs.get(db).data.get('fields').get('price');
        assert.equal(current.get('ty'),to.id);
        if (reverse) {
          assert.deepEqual(ids.map(id=>cell(id).get('data')),names);
        } else {
          const targetOptions=JSON.parse(current.get('type_option').get(String(to.id)).get('content')).options;
          assert.deepEqual(ids.map(id=>targetOptions.find(option=>option.id===cell(id).get('data'))?.name),names);
        }
        const rollback=await prepareManagedFieldConversionRestore(native,backup,await revision());
        await restoreManagedFieldConversion(native,backup,rollback.revision,rollback.dataRevision);
        assert.deepEqual(f.docs.get(db).data.get('fields').get('price').toJSON(),beforeField);
        assert.deepEqual(ids.map(id=>cell(id).toJSON()),beforeCells);
      });
  }
});
