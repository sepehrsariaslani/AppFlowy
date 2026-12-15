import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { executeExtended } from './workspace-tools.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const db = '12345678-1234-4234-8234-123456789aaa';
const row = '12345678-1234-4234-8234-123456789bbb';
const code = (expected) => (error) => error.code === expected;

function fixture() {
  const databaseDoc = new Y.Doc(), rowDoc = new Y.Doc(), dbMap = new Y.Map(), fields = new Y.Map();
  databaseDoc.getMap('data').set('database', dbMap);
  dbMap.set('id', db); dbMap.set('fields', fields); dbMap.set('views', new Y.Map());
  for (const [id, name, type, expression] of [
    ['amount', 'مبلغ', 1], ['done', 'انجام', 5], ['double', 'دوبرابر', 19, 'prop("amount") * 2'],
    ['total', 'جمع', 19, 'prop("double") + 5'], ['rel', 'ارتباط', 10],
  ]) {
    const field = new Y.Map(), options = new Y.Map(), option = new Y.Map();
    fields.set(id, field); field.set('id', id); field.set('name', name); field.set('ty', type);
    field.set('type_option', options); options.set(String(type), option);
    if (expression) option.set('expression', expression);
  }
  const rowMap = new Y.Map(), cells = new Y.Map(), amount = new Y.Map();
  rowDoc.getMap('data').set('data', rowMap);
  rowMap.set('id', row); rowMap.set('database_id', db); rowMap.set('cells', cells);
  cells.set('amount', amount); amount.set('field_type', 1); amount.set('data', '12');
  const cloud = async (path) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role: 'Owner' }];
    if (path.includes('/permission?')) {
      const id = path.split('/').at(-2);
      return { object_id: id, collab_type: id === row ? 4 : 1, can_read: true };
    }
    if (path.endsWith('/row')) return [{ id: row }];
    if (path.includes('/collab/' + db + '?')) return { object_id: db, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(databaseDoc)) };
    if (path.includes('/collab/' + row + '?')) return { object_id: row, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(rowDoc)) };
    throw new Error('Unexpected cloud path: ' + path);
  };
  return { context: { cloud, token: 'test', workspaceId: ws }, close: () => { databaseDoc.destroy(); rowDoc.destroy(); } };
}

test('validates, previews and lists the editor formula functions', async () => {
  const f = fixture();
  try {
    assert.ok((await executeExtended('list_formula_functions', {}, f.context)).some((fn) => fn.name === 'sum'));
    const validated = await executeExtended('validate_formula', { database_id: db, expression: 'prop("amount") * 2' }, f.context);
    assert.deepEqual(validated.direct, ['amount']);
    const preview = await executeExtended('evaluate_formula', { database_id: db, expression: 'prop("amount") * 2', values: { amount: 7 } }, f.context);
    assert.equal(preview.value.value, 14);
    await assert.rejects(executeExtended('evaluate_formula', { database_id: db, expression: 'prop("amount") * 2', values: { amount: 'bad' } }, f.context), code('VALIDATION_ERROR'));
    await assert.rejects(executeExtended('validate_formula', { database_id: db, expression: 'prop("missing")' }, f.context), code('VALIDATION_ERROR'));
  } finally { f.close(); }
});

test('computes nested formulas from authorized row cells and rejects unsupported inputs', async () => {
  const f = fixture();
  try {
    const graph = await executeExtended('get_formula_dependencies', { database_id: db, field_id: 'total' }, f.context);
    assert.deepEqual(graph.direct, ['double']);
    assert.deepEqual(graph.transitive, ['double', 'amount']);
    const result = await executeExtended('get_computed_field_value', { database_id: db, row_id: row, field_id: 'total' }, f.context);
    assert.equal(result.value.value, 29);
    await assert.rejects(executeExtended('get_computed_field_value', { database_id: db, row_id: row, field_id: 'rel' }, f.context), code('VALIDATION_ERROR'));
  } finally { f.close(); }
});
