import assert from 'node:assert/strict';
import { v5 as uuidv5 } from 'uuid';

import * as Y from 'yjs';
import test from 'node:test';

import {
  assertDatabaseRowIdentity,
  extractDatabaseFields,
  extractDatabaseRowDetail,
  extractDatabaseRowIds,
  extractInlineDatabaseRowIds,
} from './database-state.js';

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

test('inline row extraction preserves only the inline view order and fails closed without one', () => {
  const document = new Y.Doc();
  const database = new Y.Map();
  const inlineView = new Y.Map();
  inlineView.set('is_inline', true);
  const inlineOrders = new Y.Array();
  inlineOrders.push([
    { id: 'c0e4568a-9b1c-4a2d-8e3f-0123456789ab', height: 60 },
    { id: 'd1f5679b-ac2d-4b3e-9f40-123456789abc', height: 60 },
  ]);
  inlineView.set('row_orders', inlineOrders);
  const secondaryView = new Y.Map();
  secondaryView.set('is_inline', false);
  const secondaryOrders = new Y.Array();
  secondaryOrders.push([{ id: 'e2a678ac-bd3e-4c4f-8051-23456789abcd', height: 60 }]);
  secondaryView.set('row_orders', secondaryOrders);
  database.set('views', new Y.Map([['inline', inlineView], ['secondary', secondaryView]]));
  document.getMap('data').set('database', database);
  const state = Y.encodeStateAsUpdate(document);
  document.destroy();

  assert.deepEqual(extractInlineDatabaseRowIds(state), [
    'c0e4568a-9b1c-4a2d-8e3f-0123456789ab',
    'd1f5679b-ac2d-4b3e-9f40-123456789abc',
  ]);

  const noInline = new Y.Doc();
  const noInlineDatabase = new Y.Map();
  const nonInlineView = new Y.Map([['is_inline', false]]);
  noInlineDatabase.set('views', new Y.Map([['secondary', nonInlineView]]));
  noInline.getMap('data').set('database', noInlineDatabase);
  const noInlineState = Y.encodeStateAsUpdate(noInline);
  noInline.destroy();
  assert.throws(() => extractInlineDatabaseRowIds(noInlineState), /no inline view/i);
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

test('database fields and row details retain the web Yjs values in Cloud response shapes', () => {
  const rowId = 'c0e4568a-9b1c-4a2d-8e3f-0123456789ab';
  const databaseId = 'd1f5679b-ac2d-4b3e-9f40-123456789abc';
  const databaseDocument = new Y.Doc({ guid: databaseId });
  const database = new Y.Map();
  const fields = new Y.Map();
  const titleField = new Y.Map();
  titleField.set('id', 'title-field');
  titleField.set('name', 'Title');
  titleField.set('ty', 0);
  titleField.set('is_primary', true);
  titleField.set('type_option', new Y.Map([['0', new Y.Map([['placeholder', 'Write a title']])]]));
  const selectField = new Y.Map();
  selectField.set('id', 'status-field');
  selectField.set('name', 'Status');
  selectField.set('ty', 3);
  selectField.set('type_option', new Y.Map([['3', new Y.Map([['options', JSON.stringify([{ id: 'todo', name: 'To do' }])]])]]));
  fields.set('title-field', titleField);
  fields.set('status-field', selectField);
  database.set('id', databaseId);
  database.set('fields', fields);
  databaseDocument.getMap('data').set('database', database);
  const databaseState = Y.encodeStateAsUpdate(databaseDocument);
  databaseDocument.destroy();

  const rowDocument = new Y.Doc({ guid: rowId });
  const row = new Y.Map();
  const cells = new Y.Map();
  cells.set('title-field', new Y.Map([['data', 'Shared roadmap']]));
  row.set('id', rowId);
  row.set('database_id', databaseId);
  row.set('cells', cells);
  rowDocument.getMap('data').set('data', row);
  rowDocument.getMap('data').set('meta', new Y.Map([[uuidv5('is_document_empty', rowId), false]]));
  const rowState = Y.encodeStateAsUpdate(rowDocument);
  rowDocument.destroy();

  assert.deepEqual(extractDatabaseFields(databaseState), [
    { id: 'title-field', name: 'Title', field_type: 'RichText', type_option: { placeholder: 'Write a title' }, is_primary: true },
    { id: 'status-field', name: 'Status', field_type: 'SingleSelect', type_option: { options: [{ id: 'todo', name: 'To do' }] }, is_primary: false },
  ]);
  assert.deepEqual(extractDatabaseRowDetail(rowState, rowId, databaseId), {
    id: rowId,
    cells: { 'title-field': { data: 'Shared roadmap' } },
    has_doc: true,
    doc: null,
  });
});
