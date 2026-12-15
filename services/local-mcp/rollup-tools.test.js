import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { executeExtended } from './workspace-tools.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const db = '12345678-1234-4234-8234-123456789aaa';
const target = '12345678-1234-4234-8234-123456789aab';
const ids = ['12345678-1234-4234-8234-123456789bbb', '12345678-1234-4234-8234-123456789bbc', '12345678-1234-4234-8234-123456789bbd'];
const sourceId = '12345678-1234-4234-8234-123456789bbe';
const code = (expected) => (error) => error.code === expected;

function fixture({ denyTarget = false, missing = false } = {}) {
  const docs = new Map();
  function database(id, definitions) {
    const doc = new Y.Doc(), map = new Y.Map(), fields = new Y.Map();
    doc.getMap('data').set('database', map); map.set('id', id); map.set('fields', fields); map.set('views', new Y.Map());
    for (const [fieldId, type, options] of definitions) {
      const field = new Y.Map(), types = new Y.Map(), option = new Y.Map();
      fields.set(fieldId, field); field.set('id', fieldId); field.set('name', fieldId); field.set('ty', type);
      field.set('type_option', types); types.set(String(type), option);
      for (const [key, value] of Object.entries(options ?? {})) option.set(key, value);
    }
    docs.set(id, { doc, type: 1 });
  }
  function row(id, databaseId, values) {
    const doc = new Y.Doc(), map = new Y.Map(), cells = new Y.Map();
    doc.getMap('data').set('data', map); map.set('id', id); map.set('database_id', databaseId); map.set('cells', cells);
    for (const [fieldId, type, value] of values) {
      const cell = new Y.Map(); cells.set(fieldId, cell); cell.set('field_type', type);
      if (type === 10) { const data = new Y.Array(); cell.set('data', data); data.push(value); }
      else cell.set('data', value);
    }
    docs.set(id, { doc, type: 4 });
  }
  database(db, [
    ['rel', 10, { database_id: target }],
    ['sum', 16, { relation_field_id: 'rel', target_field_id: 'amount', calculation_type: 4, show_as: 0 }],
    ['avg', 16, { relation_field_id: 'rel', target_field_id: 'amount', calculation_type: 0, show_as: 0 }],
    ['formula', 19, { expression: 'prop("sum") + prop("avg")' }],
  ]);
  database(target, [['amount', 1]]);
  row(sourceId, db, [['rel', 10, ids]]);
  row(ids[0], target, [['amount', 1, '10']]);
  row(ids[1], target, [['amount', 1, '20']]);
  row(ids[2], target, []);
  const cloud = async (path) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role: 'Owner' }];
    if (path.includes('/permission?')) {
      const id = path.split('/').at(-2), item = docs.get(id);
      return { object_id: id, collab_type: item?.type, can_read: !(denyTarget && id === target) };
    }
    if (path.endsWith('/database/' + db + '/row')) return [{ id: sourceId }];
    if (path.endsWith('/database/' + target + '/row')) return (missing ? ids.slice(1) : ids).map((id) => ({ id }));
    const match = path.match(/\/collab\/([^?]+)\?collab_type=/), item = docs.get(match?.[1]);
    if (item) return { object_id: match[1], version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(item.doc)) };
    throw new Error('Unexpected cloud path: ' + path);
  };
  return { context: { cloud, token: 'test', workspaceId: ws }, close: () => { for (const { doc } of docs.values()) doc.destroy(); } };
}

test('computes related scalar rollups and uses them in formulas', async () => {
  const f = fixture();
  try {
    const args = { database_id: db, row_id: sourceId };
    const sum = await executeExtended('get_computed_field_value', { ...args, field_id: 'sum' }, f.context);
    assert.deepEqual(sum.value, { type: 'number', value: 30 });
    assert.equal(sum.related_count, 3);
    const formula = await executeExtended('get_computed_field_value', { ...args, field_id: 'formula' }, f.context);
    assert.deepEqual(formula.value, { type: 'number', value: 45 });
  } finally { f.close(); }
});

test('rejects inaccessible and missing rollup targets', async () => {
  for (const [options, expected] of [[{ denyTarget: true }, 'PERMISSION_DENIED'], [{ missing: true }, 'RESOURCE_NOT_FOUND']]) {
    const f = fixture(options);
    try {
      await assert.rejects(executeExtended('get_computed_field_value', {
        database_id: db, row_id: sourceId, field_id: 'sum',
      }, f.context), code(expected));
    } finally { f.close(); }
  }
});
