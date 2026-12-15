import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { executeExtended } from './workspace-tools.js';
import { resolveRollupTarget, validateRollupCalculation } from './native-rollup.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const db = '12345678-1234-4234-8234-123456789aaa';
const target = '12345678-1234-4234-8234-123456789aab';
const nestedDb = '12345678-1234-4234-8234-123456789aac';
const nestedIds = ['12345678-1234-4234-8234-123456789cc1', '12345678-1234-4234-8234-123456789cc2', '12345678-1234-4234-8234-123456789cc3'];
const ids = ['12345678-1234-4234-8234-123456789bbb', '12345678-1234-4234-8234-123456789bbc', '12345678-1234-4234-8234-123456789bbd'];
const sourceId = '12345678-1234-4234-8234-123456789bbe';
const code = (expected) => (error) => error.code === expected;

function fixture({ denyTarget = false, denyNested = false, missing = false, cycle = false } = {}) {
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
    ['range', 16, { relation_field_id: 'rel', target_field_id: 'amount', calculation_type: 11 }],
    ['mode', 16, { relation_field_id: 'rel', target_field_id: 'amount', calculation_type: 12 }],
    ['checked', 16, { relation_field_id: 'rel', target_field_id: 'flag', calculation_type: 13 }],
    ['unchecked', 16, { relation_field_id: 'rel', target_field_id: 'flag', calculation_type: 14 }],
    ['percent', 16, { relation_field_id: 'rel', target_field_id: 'flag', calculation_type: 19 }],
    ['dateRange', 16, { relation_field_id: 'rel', target_field_id: 'when', calculation_type: 10 }],
    ['latest', 16, { relation_field_id: 'rel', target_field_id: 'when', calculation_type: 9 }],
    ['dateFormula', 19, { expression: 'prop("dateRange")' }],
    ['formulaSum', 16, { relation_field_id: 'rel', target_field_id: 'calculated', calculation_type: 4 }],
    ['textList', 16, { relation_field_id: 'rel', target_field_id: 'label', calculation_type: 5, show_as: 1 }],
    ['uniqueList', 16, { relation_field_id: 'rel', target_field_id: 'label', calculation_type: 5, show_as: 2 }],
    ['creators', 16, { relation_field_id: 'rel', target_field_id: 'creator', calculation_type: 17 }],
    ['selectList', 16, { relation_field_id: 'rel', target_field_id: 'tags', calculation_type: 5, show_as: 1 }],
    ['selectUnique', 16, { relation_field_id: 'rel', target_field_id: 'tags', calculation_type: 17 }],
    ['selectCount', 16, { relation_field_id: 'rel', target_field_id: 'tags', calculation_type: 18, condition_value: '["a","b"]' }],
    ['selectPercent', 16, { relation_field_id: 'rel', target_field_id: 'tags', calculation_type: 21, condition_value: 'b' }],
    ['nestedFormulaSum', 16, { relation_field_id: 'rel', target_field_id: 'nestedFormula', calculation_type: 4 }],
    ['nestedDirect', 16, { relation_field_id: 'rel', target_field_id: 'nestedSum', calculation_type: 4 }],
    ['cycleFormula', 19, { expression: 'prop("nestedFormulaSum")' }],
  ]);
  database(target, [['amount', 1], ['flag', 5], ['when', 2], ['label', 0], ['creator', 17],
    ['tags', 4, { content: JSON.stringify({ options: [{ id: 'a', name: 'اول' }, { id: 'b', name: 'دوم' }] }) }],
    ['twice', 19, { expression: 'prop("amount") * 2' }],
    ['calculated', 19, { expression: 'prop("twice")' }],
    ['nestedRel', 10, { database_id: cycle ? db : nestedDb }],
    ['nestedSum', 16, { relation_field_id: 'nestedRel', target_field_id: cycle ? 'cycleFormula' : 'amount', calculation_type: 4 }],
    ['nestedFormula', 19, { expression: 'prop("nestedSum") * 2' }]]);
  database(nestedDb, [['amount', 1]]);
  row(sourceId, db, [['rel', 10, ids]]);
  row(ids[0], target, [['amount', 1, '۱۰'], ['flag', 5, 'Yes'], ['when', 2, '1700000000'], ['label', 0, 'الف'], ['tags', 4, 'a,b']]);
  row(ids[1], target, [['amount', 1, '٢٠'], ['flag', 5, 'No'], ['when', 2, '1700000100'], ['label', 0, 'الف'], ['tags', 4, 'b,a']]);
  row(ids[2], target, []);
  for (const [index, id] of nestedIds.entries()) row(id, nestedDb, [['amount', 1, String([10, 20, 7][index])]]);
  for (const [index, id] of ids.slice(0, 2).entries()) {
    const cells = docs.get(id).doc.getMap('data').get('data').get('cells');
    const cell = new Y.Map(), values = new Y.Array();
    cells.set('nestedRel', cell); cell.set('field_type', 10); cell.set('data', values);
    values.push(cycle ? [sourceId] : index === 0 ? nestedIds.slice(0, 2) : [nestedIds[2]]);
  }
  for (const id of ids.slice(0, 2)) docs.get(id).doc.getMap('data').get('data').set('created_by', '123');
  const cloud = async (path) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role: 'Owner' }];
    if (path.includes('/permission?')) {
      const id = path.split('/').at(-2), item = docs.get(id);
      return { object_id: id, collab_type: item?.type, can_read: !(denyTarget && id === target || denyNested && id === nestedDb) };
    }
    if (path.endsWith('/database/' + db + '/row')) return [{ id: sourceId }];
    if (path.endsWith('/database/' + target + '/row')) return (missing ? ids.slice(1) : ids).map((id) => ({ id }));
    if (path.endsWith('/database/' + nestedDb + '/row')) return nestedIds.map((id) => ({ id }));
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

test('matches calculated numeric, checkbox and date rollups and typed formula values', async () => {
  const f = fixture();
  try {
    const compute = (field_id) => executeExtended('get_computed_field_value', {
      database_id: db, row_id: sourceId, field_id,
    }, f.context);
    for (const [field, expected] of [['range', 10], ['mode', 10], ['checked', 1], ['unchecked', 2],
      ['percent', (1 / 3) * 100], ['formulaSum', 60]]) {
      assert.deepEqual((await compute(field)).value, { type: 'number', value: expected });
    }
    const range = { start: 1700000000000, end: 1700000100000, includeTime: false };
    assert.deepEqual((await compute('dateRange')).value, { type: 'date', value: range });
    assert.deepEqual((await compute('latest')).value, { type: 'date', value: { start: range.end, includeTime: false } });
    assert.deepEqual((await compute('dateFormula')).value, { type: 'date', value: range });
  } finally { f.close(); }
});

test('reads text lists and attribution counts with native display modes', async () => {
  const f = fixture();
  try {
    const compute = (field_id) => executeExtended('get_computed_field_value', { database_id: db, row_id: sourceId, field_id }, f.context);
    assert.deepEqual((await compute('textList')).value, { type: 'list', value: ['الف', 'الف'] });
    assert.deepEqual((await compute('uniqueList')).value, { type: 'list', value: ['الف'] });
    assert.deepEqual((await compute('creators')).value, { type: 'number', value: 1 });
  } finally { f.close(); }
});

test('reads native select labels, unique combinations and option conditions', async () => {
  const f = fixture();
  try {
    const compute = (field_id) => executeExtended('get_computed_field_value', { database_id: db, row_id: sourceId, field_id }, f.context);
    assert.deepEqual((await compute('selectList')).value, { type: 'list', value: ['اول,دوم', 'دوم,اول'] });
    assert.deepEqual((await compute('selectUnique')).value, { type: 'number', value: 1 });
    assert.deepEqual((await compute('selectCount')).value, { type: 'number', value: 2 });
    assert.deepEqual((await compute('selectPercent')).value, { type: 'number', value: 2 / 3 * 100 });
  } finally { f.close(); }
});

test('rejects invalid formula dependencies and mismatched rollup calculations', () => {
  const fields = [
    { id: 'rollup', name: 'rollup', type: 16, options: { calculation_type: 4 } },
    { id: 'formula', name: 'formula', type: 19, options: { expression: 'prop("rollup")' } },
  ];
  assert.throws(() => resolveRollupTarget(fields[1], fields), code('UNSUPPORTED_CAPABILITY'));
  assert.throws(() => validateRollupCalculation(4, 5), code('UNSUPPORTED_CAPABILITY'));
  assert.throws(() => validateRollupCalculation(13, 1), code('UNSUPPORTED_CAPABILITY'));
});

test('evaluates scalar rollups through related formulas with shared permissions and cycle limits', async () => {
  const compute = (context) => executeExtended('get_computed_field_value', {
    database_id: db, row_id: sourceId, field_id: 'nestedFormulaSum',
  }, context);
  for (const [options, expected] of [[{}, null], [{ denyNested: true }, 'PERMISSION_DENIED'], [{ cycle: true }, 'VALIDATION_ERROR']]) {
    const f = fixture(options);
    try {
      if (expected) await assert.rejects(compute(f.context), code(expected));
      else assert.deepEqual((await compute(f.context)).value, { type: 'number', value: 74 });
    } finally { f.close(); }
  }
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

test('resolves numeric formula and scalar rollup outputs as numeric targets', async () => {
  const { resolveRollupTarget, validateRollupCalculation } = await import('./native-rollup.js');
  const fields = [
    { id: 'n', name: 'مبلغ', type: 1 },
    { id: 'f', name: 'پیشرفت', type: 19, options: { expression: 'if(prop("مبلغ") > 0, 100, 0)' } },
    { id: 'r', name: 'میانگین', type: 16, options: { calculation_type: 0, show_as: 0 } },
  ];
  for (const field of fields.slice(1)) {
    const resolved = resolveRollupTarget(field, fields);
    assert.equal(resolved.type, 1);
    for (const calculation of [0, 1, 2, 3, 4]) assert.doesNotThrow(() => validateRollupCalculation(calculation, resolved.type));
  }
  assert.throws(() => resolveRollupTarget({ ...fields[2], options: { calculation_type: 0, show_as: 1 } }, fields),
    (e) => e.code === 'UNSUPPORTED_CAPABILITY');
});


test('evaluates a numeric rollup whose target is another rollup', async () => {
  const f = fixture();
  try {
    const result = await executeExtended('get_computed_field_value', {
      database_id: db, row_id: sourceId, field_id: 'nestedDirect',
    }, f.context);
    assert.equal(result.value.value, 37);
  } finally { f.close(); }
});
