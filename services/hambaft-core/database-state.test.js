import assert from 'node:assert/strict';

import * as Y from 'yjs';
import test from 'node:test';

import { assertDatabaseRowIdentity, extractDatabaseRowIds } from './database-state.js';

test('database state extraction returns unique row ids from every database view', () => {
  const document = new Y.Doc();
  const database = new Y.Map();
  const views = new Y.Map();
  const grid = new Y.Map();
  const form = new Y.Map();
  const rowId = 'c0e4568a-9b1c-4a2d-8e3f-0123456789ab';
  const deletedRowId = 'd1f5679b-ac2d-4b3e-9f40-123456789abc';
  const publicOrders = new Y.Array();
  const formOrders = new Y.Array();
  publicOrders.push([{ id: rowId, height: 60 }, { id: deletedRowId, height: 60, is_deleted: true }]);
  formOrders.push([{ id: rowId, height: 60 }]);
  grid.set('row_orders', publicOrders);
  form.set('row_orders', formOrders);
  views.set('grid', grid);
  views.set('form', form);
  database.set('views', views);
  document.getMap('data').set('database', database);
  const state = Y.encodeStateAsUpdate(document);
  document.destroy();

  assert.deepEqual(extractDatabaseRowIds(state).sort(), [rowId, deletedRowId].sort());
});

test('database state extraction fails closed for invalid row ids and missing database roots', () => {
  const invalid = new Y.Doc();
  const database = new Y.Map();
  const view = new Y.Map();
  const rowOrders = new Y.Array();
  rowOrders.push([{ id: 'not-a-uuid', height: 60 }]);
  view.set('row_orders', rowOrders);
  database.set('views', new Y.Map([['grid', view]]));
  invalid.getMap('data').set('database', database);
  const invalidState = Y.encodeStateAsUpdate(invalid);
  invalid.destroy();

  assert.throws(() => extractDatabaseRowIds(invalidState), /invalid row id/i);
  const missingRoot = new Y.Doc();
  const missingRootState = Y.encodeStateAsUpdate(missingRoot);
  missingRoot.destroy();
  assert.throws(() => extractDatabaseRowIds(missingRootState), /no database root/i);
});

test('database row state must identify the authorized row and database', () => {
  const rowId = 'c0e4568a-9b1c-4a2d-8e3f-0123456789ab';
  const databaseId = 'd1f5679b-ac2d-4b3e-9f40-123456789abc';
  const document = new Y.Doc({ guid: rowId });
  const row = new Y.Map();
  row.set('id', rowId);
  row.set('database_id', databaseId);
  document.getMap('data').set('data', row);
  const state = Y.encodeStateAsUpdate(document);
  document.destroy();

  assert.equal(assertDatabaseRowIdentity(state, rowId, databaseId), true);
  assert.throws(() => assertDatabaseRowIdentity(state, rowId, 'e2a678ac-bd3e-4c4f-8051-23456789abcd'), /identity does not match/i);

  const wrongShape = new Y.Doc({ guid: rowId });
  const misplacedRow = new Y.Map();
  misplacedRow.set('id', rowId);
  misplacedRow.set('database_id', databaseId);
  wrongShape.getMap('data').set('database_row', misplacedRow);
  const wrongShapeState = Y.encodeStateAsUpdate(wrongShape);
  wrongShape.destroy();
  assert.throws(() => assertDatabaseRowIdentity(wrongShapeState, rowId, databaseId), /identity does not match/i);
});
