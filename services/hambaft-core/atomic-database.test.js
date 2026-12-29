import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import * as Y from 'yjs';

import {
  AtomicDatabaseError,
  createInitialDatabase,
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

test('default database recipes match each supported layout, including Form and timezone layouts', () => {
  for (const layout of [0, 1, 3, 4, 5, 6]) {
    const request = command();
    request.database.layout = layout;
    assert.equal(validateDefaultDatabaseRequest(request).database.layout, layout);
  }
  for (const layout of [2, 8]) {
    const request = command();
    request.database.layout = layout;
    request.database.timezone_id = 'Asia/Tehran';
    request.database.initial_row_ids = [];
    assert.equal(validateDefaultDatabaseRequest(request).database.layout, layout);
  }
  const form = command();
  form.database.layout = 7;
  form.database.responses_view_id = randomUUID();
  form.database.initial_row_ids = [];
  assert.equal(validateDefaultDatabaseRequest(form).database.responses_view_id, form.database.responses_view_id);
});

test('default database recipes reject unsupported layout and mismatched row, response, and timezone identities', () => {
  const request = command();
  request.database = {
    ...request.database,
    layout: 9,
    initial_row_ids: [],
  };

  assert.throws(() => validateDefaultDatabaseRequest(request),
    (error) => error instanceof AtomicDatabaseError && error.status === 501 && error.code === 'DATABASE_LAYOUT_NOT_IMPLEMENTED');
  const calendar = command();
  calendar.database.layout = 2;
  calendar.database.initial_row_ids = [];
  calendar.database.timezone_id = 'Not/A_Timezone';
  assert.throws(() => validateDefaultDatabaseRequest(calendar),
    (error) => error instanceof AtomicDatabaseError && error.status === 400);
  const form = command();
  form.database.layout = 7;
  form.database.initial_row_ids = [];
  form.database.responses_view_id = null;
  assert.throws(() => validateDefaultDatabaseRequest(form),
    (error) => error instanceof AtomicDatabaseError && error.status === 400);
  const grid = command();
  grid.database.initial_row_ids[0] = grid.database.view_id;
  assert.throws(() => validateDefaultDatabaseRequest(grid),
    (error) => error instanceof AtomicDatabaseError && error.status === 400);
});

test('initial Grid Yjs graph contains its canonical inline order and three real row documents', () => {
  const databaseId = randomUUID();
  const viewId = randomUUID();
  const rowIds = [randomUUID(), randomUUID(), randomUUID()];
  const graph = createInitialDatabase({ databaseId, viewId, layout: 0, name: 'Grid', embedded: false, rowIds });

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

test('initial Board, Calendar, and Timeline graphs carry real grouping and date settings', () => {
  for (const [layout, rowIds] of [[1, [randomUUID(), randomUUID(), randomUUID()]], [2, []], [8, []]]) {
    const databaseId = randomUUID();
    const viewId = randomUUID();
    const graph = createInitialDatabase({ databaseId, viewId, layout, name: `layout-${layout}`, embedded: false, rowIds,
      timezoneId: layout === 1 ? null : 'Asia/Tehran' });

    try {
      const database = graph.databaseDoc.getMap('data').get('database');
      const view = database.get('views').get(viewId);
      const dateField = [...database.get('fields').values()].find((field) => field.get('name') === 'Date');

      assert.equal(Number(view.get('layout')), layout);
      if (layout === 1) {
        const group = view.get('groups').get(0);
        assert.equal(database.get('fields').has(group.get('field_id')), true);
        assert.equal(group.get('groups').get(0).length > 0, true);
      } else {
        assert.ok(dateField);
        assert.equal(dateField.get('type_option').get('2').get('timezone_id'), 'Asia/Tehran');
        const settingsKey = String(layout);
        assert.equal(view.get('layout_settings').get(settingsKey).get('field_id'), dateField.get('id'));
        assert.equal(view.get('row_orders').length, 0);
      }
      assert.deepEqual(graph.rows.map((row) => row.guid), rowIds);
    } finally {
      graph.databaseDoc.destroy();
      graph.rows.forEach((row) => row.destroy());
    }
  }
});

test('initial Form graph includes an empty companion Grid responses view', () => {
  const databaseId = randomUUID();
  const viewId = randomUUID();
  const responsesViewId = randomUUID();
  const graph = createInitialDatabase({ databaseId, viewId, layout: 7, name: 'Form', embedded: false, rowIds: [], responsesViewId });

  try {
    const views = graph.databaseDoc.getMap('data').get('database').get('views');
    assert.equal(Number(views.get(viewId).get('layout')), 7);
    assert.equal(Number(views.get(responsesViewId).get('layout')), 0);
    assert.equal(views.get(responsesViewId).get('row_orders').length, 0);
    assert.equal(views.get(viewId).get('field_orders').length, 3);
  } finally {
    graph.databaseDoc.destroy();
    graph.rows.forEach((row) => row.destroy());
  }
});
