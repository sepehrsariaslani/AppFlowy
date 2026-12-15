import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { validateFormula } from './formula-validator.js';
import { describeNativeFields, describeNativeView, readNativeDatabase } from './native-database.js';
import { executeExtended } from './workspace-tools.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const db = '12345678-1234-4234-8234-123456789aaa';
const target = '12345678-1234-4234-8234-123456789bbb';
const view = '12345678-1234-4234-8234-123456789ccc';
const dashboard = '12345678-1234-4234-8234-123456789ddd';
const parent = '12345678-1234-4234-8234-123456789eee';
const base = '/api/workspace/' + ws;
function fixture() {
  const docs = new Map();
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
    if (p.endsWith('/permission')) return { object_id: p.split('/').at(-2), collab_type: 1,
      governing_view_id: view, can_read: true, can_write: true };
    if (p.endsWith('/folder')) return { view_id: url.searchParams.get('root_view_id'), access_level: 50, is_locked: locked };
    if (p === base + '/database') return [{ id: db, views: [{ view_id: view }, { view_id: dashboard }] }];
    if (p.endsWith('/database-view') && options.method === 'POST') {
      docs.get(db).addView(dashboard); writes++;
      return { database_id: db, view_id: dashboard };
    }
    if (p.endsWith('/update-name') && options.method === 'POST') { writes++; return null; }
    if (p.includes('/page-view/')) return { view: { view_id: p.split('/').at(-1), parent_view_id: parent, name: 'جدول' } };
    const match = p.match(/\/collab\/([^/]+)(\/web-update)?$/);
    if (match) {
      const entry = docs.get(match[1]);
      if (!entry) throw Error('unknown database');
      if (match[2]) { Y.applyUpdate(entry.doc, Uint8Array.from(options.body.doc_state)); writes++; return null; }
      return { object_id: match[1], version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(entry.doc)) };
    }
    if (p.endsWith('/fields')) return [{ id: 'price', name: 'قیمت', field_type: 'Number' }, { id: 'title', name: 'نام', field_type: 'RichText' }];
    throw Error('unexpected path: ' + p);
  };
  return { docs, cloud, writes: () => writes, lock: () => { locked = true; },
    context: { cloud, token: 'test', workspaceId: ws, userId: 'test', scope: 'read write delete admin' },
    close: () => { for (const { doc } of docs.values()) doc.destroy(); } };
}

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
