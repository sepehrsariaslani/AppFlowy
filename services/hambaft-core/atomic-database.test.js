import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import * as Y from 'yjs';

import {
  AtomicDatabaseError,
  createInitialGridDatabase,
  validateDefaultDatabaseRequest,
} from './atomic-database.js';

function command() {
  return {
    schema_version: 'v1',
    request_id: randomUUID(),
    parent_view_id: randomUUID(),
    container_id: randomUUID(),
    name: 'پروژه‌ها',
    position: { kind: 'end' },
    database: {
      database_id: randomUUID(),
      view_id: randomUUID(),
      name: 'Grid',
      layout: 0,
      embedded: false,
      responses_view_id: null,
      initial_row_ids: [randomUUID(), randomUUID(), randomUUID()],
      timezone_id: null,
    },
  };
}

test('default database request canonicalizes identities and enforces the Grid recipe', () => {
  const request = command();
  request.request_id = request.request_id.toUpperCase();
  request.database.database_id = request.database.database_id.toUpperCase();

  const normalized = validateDefaultDatabaseRequest(request);

  assert.equal(normalized.request_id, request.request_id.toLowerCase());
  assert.equal(normalized.database.database_id, request.database.database_id.toLowerCase());
  assert.deepEqual(normalized.position, { kind: 'end' });
  assert.throws(() => validateDefaultDatabaseRequest({ ...request, database: { ...request.database, initial_row_ids: [] } }),
    (error) => error instanceof AtomicDatabaseError && error.status === 400);
});

test('non-Grid default databases are rejected until their complete graph is supported', () => {
  const request = command();
  request.database = {
    ...request.database,
    layout: 7,
    responses_view_id: randomUUID(),
    initial_row_ids: [],
  };

  assert.throws(() => validateDefaultDatabaseRequest(request),
    (error) => error instanceof AtomicDatabaseError && error.status === 501 && error.code === 'DATABASE_LAYOUT_NOT_IMPLEMENTED');
});

test('initial Grid Yjs graph contains its canonical inline order and three real row documents', () => {
  const databaseId = randomUUID();
  const viewId = randomUUID();
  const rowIds = [randomUUID(), randomUUID(), randomUUID()];
  const graph = createInitialGridDatabase({ databaseId, viewId, name: 'Grid', embedded: false, rowIds });

  try {
    const root = graph.databaseDoc.getMap('data').get('database');
    const fields = root.get('fields');
    const views = root.get('views');
    const inlineId = root.get('metas').get('iid');
    const primaryFields = [...fields.values()].filter((field) => field.get('is_primary'));

    assert.equal(root.get('id'), databaseId);
    assert.equal(primaryFields.length, 1);
    assert.deepEqual([...views.get(inlineId).get('row_orders').toArray()].map((item) => item.id), rowIds);
    assert.deepEqual([...views.get(viewId).get('field_orders').toArray()].map((item) => item.id), [...fields.keys()]);
    assert.equal(views.get(viewId).get('is_inline'), false);
    assert.equal(views.get(inlineId).get('is_inline'), true);
    assert.deepEqual(graph.rows.map((row) => row.guid), rowIds);
    for (const row of graph.rows) {
      const body = row.getMap('data').get('data');
      assert.equal(body.get('database_id'), databaseId);
      assert.ok(body.get('cells') instanceof Y.Map);
    }
  } finally {
    graph.databaseDoc.destroy();
    graph.rows.forEach((row) => row.destroy());
  }
});
