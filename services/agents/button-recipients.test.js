import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { readButtonPersonIds } from './button-recipients.js';

const person = '00000000-0000-4000-8000-000000000001';
test('reads only a valid bounded person cell and rejects changed or malformed values', () => {
  const doc = new Y.Doc(), row = doc.getMap('row'), cells = new Y.Map(), cell = new Y.Map();
  try {
    row.set('cells', cells); cells.set('owner', cell);
    cell.set('field_type', 15); cell.set('data', JSON.stringify([person]));
    assert.deepEqual(readButtonPersonIds(row, 'owner'), [person]);
    assert.deepEqual(readButtonPersonIds(row, 'missing'), []);
    cell.set('source_field_type', 0);
    assert.throws(() => readButtonPersonIds(row, 'owner'), { code: 'changed' });
    cell.delete('source_field_type'); cell.set('data', JSON.stringify([person, person]));
    assert.throws(() => readButtonPersonIds(row, 'owner'), { code: 'invalid_arguments' });
    cell.set('data', 'not json');
    assert.throws(() => readButtonPersonIds(row, 'owner'), { code: 'changed' });
  } finally { doc.destroy(); }
});
