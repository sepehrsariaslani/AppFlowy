import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';

import {
  appendDatabaseField,
  legacyUpsertRowId,
  mapLegacyCellsToFieldIds,
  validateLegacyFieldRequest,
  validateLegacyRowRequest,
} from './database-mutations.js';

const workspaceId = 'c801d5c1-cafa-4e31-bf25-6028bdecd186';
const databaseId = 'bd030f77-4083-48fd-bb8b-0f47ed750ee6';

function databaseState() {
  const doc = new Y.Doc({ guid: databaseId });
  const database = new Y.Map();
  const fields = new Y.Map();
  const views = new Y.Map();
  for (const [fieldId, name] of [['field-title', 'Title'], ['field-state-a', 'Status'], ['field-state-b', 'Status']]) {
    fields.set(fieldId, new Y.Map([['id', fieldId], ['name', name], ['ty', 0], ['type_option', new Y.Map()]]));
  }
  for (const viewId of ['view-one', 'view-two']) {
    views.set(viewId, new Y.Map([
      ['field_orders', new Y.Array()],
      ['field_settings', new Y.Map()],
    ]));
  }
  database.set('id', databaseId);
  database.set('fields', fields);
  database.set('views', views);
  doc.getMap('data').set('database', database);
  return doc;
}

test('legacy row validation fails closed on unsupported row documents and unsafe cells', () => {
  assert.deepEqual(validateLegacyRowRequest({ cells: { Title: 'One' } }), { cells: { Title: 'One' }, pre_hash: undefined });
  assert.throws(() => validateLegacyRowRequest({ cells: {}, document: 'paragraph' }), { code: 'ROW_DOCUMENTS_NOT_IMPLEMENTED', status: 501 });
  assert.throws(() => validateLegacyRowRequest({ cells: { Title: { constructor: 'unsafe' } } }), { code: 'INVALID_REQUEST', status: 400 });
});

test('legacy cells resolve by field id or a unique field name and reject ambiguous names', () => {
  const doc = databaseState();
  try {
    const state = Y.encodeStateAsUpdate(doc);
    assert.deepEqual(mapLegacyCellsToFieldIds(state, { Title: 'One', 'field-state-a': 'Ready' }), {
      'field-title': { data: 'One' },
      'field-state-a': { data: 'Ready' },
    });
    assert.throws(() => mapLegacyCellsToFieldIds(state, { Missing: 'value' }), { code: 'INVALID_REQUEST', status: 400 });
    assert.throws(() => mapLegacyCellsToFieldIds(state, { Status: 'Ready' }), { code: 'INVALID_REQUEST', status: 400 });
  } finally {
    doc.destroy();
  }
});

test('field creation validates the Cloud payload and adds field order and settings to each view', () => {
  const request = validateLegacyFieldRequest({ name: 'Priority', field_type: 1, type_option_data: { format: 0 } });
  assert.deepEqual(request, { name: 'Priority', field_type: 1, type_option_data: { format: 0 } });
  assert.throws(() => validateLegacyFieldRequest({ name: ' ', field_type: 1 }), { code: 'INVALID_REQUEST', status: 400 });

  const doc = databaseState();
  try {
    appendDatabaseField(doc, {
      fieldId: 'field-priority',
      name: request.name,
      fieldType: request.field_type,
      typeOptionData: request.type_option_data,
    });
    const database = doc.getMap('data').get('database');
    assert.equal(database.get('fields').get('field-priority').get('name'), 'Priority');
    for (const view of database.get('views').values()) {
      assert.deepEqual(view.get('field_orders').toArray(), [{ id: 'field-priority' }]);
      assert.equal(view.get('field_settings').get('field-priority').get('width'), 180);
    }
  } finally {
    doc.destroy();
  }
});

test('legacy upsert row identities are stable within a workspace and database', () => {
  const first = legacyUpsertRowId(workspaceId, databaseId, 'source-key');
  assert.equal(first, '3e64428d-e4ea-3d81-9494-a43c49728ce0');
  assert.equal(legacyUpsertRowId(workspaceId, databaseId, 'source-key'), first);
  assert.notEqual(legacyUpsertRowId(workspaceId, databaseId, 'other-key'), first);
  assert.notEqual(legacyUpsertRowId('f8fa33e7-99c8-4db4-b4b2-f9afe7b4ceda', databaseId, 'source-key'), first);
  assert.notEqual(legacyUpsertRowId(workspaceId, '60d882d3-83cc-49e1-a774-e1d883645e51', 'source-key'), first);
});
