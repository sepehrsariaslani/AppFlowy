import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import * as Y from 'yjs';
import test from 'node:test';

import {
  appendDefaultRowToDatabase,
  createDefaultRowCollaboration,
  encodeCreatedRowCollaboration,
  validateDefaultRowRequest,
} from './database-row-creation.js';

const databaseId = randomUUID();
const viewId = randomUUID();
const otherViewId = randomUUID();
const anchorId = randomUUID();

function command(overrides = {}) {
  return {
    schema_version: 'v1',
    request_id: randomUUID(),
    row_id: randomUUID(),
    database_restore_id: '00000000-0000-0000-0000-000000000000',
    source_view_id: viewId,
    cells: { title: { data: 'New row' } },
    height: 48,
    visibility: true,
    presentation: { icon_url: null, cover: null },
    position: { kind: 'before', row_id: anchorId },
    ...overrides,
  };
}

function databaseDocument() {
  const doc = new Y.Doc({ guid: databaseId });
  const database = new Y.Map();
  const fields = new Y.Map();
  fields.set('title', new Y.Map([['id', 'title']]));
  const source = new Y.Map();
  const sourceOrders = new Y.Array();
  sourceOrders.push([{ id: anchorId, height: 36 }]);
  source.set('row_orders', sourceOrders);
  const other = new Y.Map();
  const otherOrders = new Y.Array();
  otherOrders.push([{ id: randomUUID(), height: 36 }]);
  other.set('row_orders', otherOrders);
  database.set('id', databaseId);
  database.set('fields', fields);
  database.set('views', new Y.Map([[viewId, source], [otherViewId, other]]));
  doc.getMap('data').set('database', database);
  return doc;
}

test('default row request validation canonicalizes IDs and rejects invalid commands', () => {
  const valid = command({ request_id: randomUUID().toUpperCase() });
  validateDefaultRowRequest(valid);
  assert.equal(valid.request_id, valid.request_id.toLowerCase());

  assert.throws(() => validateDefaultRowRequest(command({ height: 0 })), /height is invalid/i);
  assert.throws(() => validateDefaultRowRequest(command({ cells: { unknown: null } })), /cell must be an object/i);
  assert.throws(() => validateDefaultRowRequest(command({ position: { kind: 'before', row_id: 'invalid' } })), /must be a UUID/i);
});

test('default row insertion preserves the requested source position and appends to views without the anchor', () => {
  const doc = databaseDocument();
  const request = validateDefaultRowRequest(command());
  appendDefaultRowToDatabase(doc, request, databaseId);
  const views = doc.getMap('data').get('database').get('views');
  assert.deepEqual(views.get(viewId).get('row_orders').toArray().map((entry) => entry.id), [request.row_id, anchorId]);
  assert.equal(views.get(otherViewId).get('row_orders').toArray().at(-1).id, request.row_id);
  doc.destroy();
});

test('default row creation persists the AppFlowy Web row shape and emits a valid activation envelope', () => {
  const request = validateDefaultRowRequest(command({ presentation: {
    icon_url: 'https://example.test/icon.png',
    cover: { data: 'cover-data', upload_type: 0, cover_type: 1, offset: 0 },
  } }));
  const doc = createDefaultRowCollaboration(request, databaseId);
  const data = doc.getMap('data');
  const row = data.get('data');
  assert.equal(row.get('id'), request.row_id);
  assert.equal(row.get('database_id'), databaseId);
  assert.equal(row.get('height'), 48);
  assert.deepEqual(row.get('cells').get('title').toJSON(), { data: 'New row' });
  assert.equal(data.get('meta').size, 3);

  const encoded = Buffer.from(encodeCreatedRowCollaboration(doc), 'base64');
  let offset = 0;
  const readBytes = () => {
    const length = Number(encoded.readBigUInt64LE(offset));
    offset += 8;
    const result = encoded.subarray(offset, offset + length);
    offset += length;
    return result;
  };
  const stateVector = readBytes();
  const state = readBytes();
  assert.equal(encoded[offset], 0);
  assert.equal(offset + 1, encoded.length);
  const restored = new Y.Doc({ guid: request.row_id });
  Y.applyUpdate(restored, state);
  assert.deepEqual(Y.decodeStateVector(stateVector), Y.decodeStateVector(Y.encodeStateVector(restored)));
  assert.equal(restored.getMap('data').get('data').get('database_id'), databaseId);
  restored.destroy();
  doc.destroy();
});

test('default row metadata accepts legacy hash UUIDs with non-RFC version bits', () => {
  const legacyRowId = '00000000-0000-0000-0000-000000000001';
  const doc = createDefaultRowCollaboration(command({ row_id: legacyRowId }), databaseId);
  const meta = doc.getMap('data').get('meta');
  assert.equal(meta.get('afd7c4e9-2f47-537f-bc2e-6dbccdb4f900'), true);
  doc.destroy();
});

test('default row insertion fails closed for fields outside the database and missing anchors', () => {
  const doc = databaseDocument();
  assert.throws(() => appendDefaultRowToDatabase(doc, validateDefaultRowRequest(command({ cells: { unknown: { data: 'x' } } })), databaseId), /not in this database/i);
  assert.throws(() => appendDefaultRowToDatabase(doc, validateDefaultRowRequest(command({ position: { kind: 'after', row_id: randomUUID() } })), databaseId), /no longer available/i);
  doc.destroy();
});
