import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { AtomicDatabaseViewError, validateDefaultDatabaseViewRequest } from './atomic-database-view.js';

function command(layout = 0) {
  return {
    schema_version: 'v1',
    request_id: randomUUID(),
    database_restore_id: '00000000-0000-0000-0000-000000000000',
    view: {
      database_id: randomUUID(),
      view_id: randomUUID(),
      parent_view_id: randomUUID(),
      source_view_id: randomUUID(),
      name: 'نمای آزمایشی',
      layout,
      embedded: false,
      responses_view_id: layout === 7 ? randomUUID() : null,
      timezone_id: [2, 8].includes(layout) ? 'Asia/Tehran' : null,
    },
    position: { kind: 'end' },
    icon: null,
    extra: null,
  };
}

test('database view requests validate supported layouts and canonicalize identities', () => {
  for (const layout of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
    const request = command(layout);
    request.request_id = request.request_id.toUpperCase();
    request.view.database_id = request.view.database_id.toUpperCase();

    const normalized = validateDefaultDatabaseViewRequest(request);

    assert.equal(normalized.request_id, request.request_id.toLowerCase());
    assert.equal(normalized.view.database_id, request.view.database_id.toLowerCase());
    assert.deepEqual(normalized.position, { kind: 'end' });
  }
});

test('database view requests reject mismatched form, timezone, identities, restore state, and unsupported layouts', () => {
  const form = command(7);
  form.view.responses_view_id = null;
  assert.throws(() => validateDefaultDatabaseViewRequest(form),
    (error) => error instanceof AtomicDatabaseViewError && error.status === 400);

  const calendar = command(2);
  calendar.view.timezone_id = 'Not/A_Timezone';
  assert.throws(() => validateDefaultDatabaseViewRequest(calendar),
    (error) => error instanceof AtomicDatabaseViewError && error.status === 400);

  const duplicate = command();
  duplicate.view.view_id = duplicate.view.source_view_id;
  assert.throws(() => validateDefaultDatabaseViewRequest(duplicate),
    (error) => error instanceof AtomicDatabaseViewError && error.status === 400);

  const dashboard = command();
  dashboard.view.layout = 9;
  assert.throws(() => validateDefaultDatabaseViewRequest(dashboard),
    (error) => error instanceof AtomicDatabaseViewError && error.status === 501 && error.code === 'DATABASE_LAYOUT_NOT_IMPLEMENTED');

  const invalidRestore = command();
  invalidRestore.database_restore_id = 'not-a-uuid';
  assert.throws(() => validateDefaultDatabaseViewRequest(invalidRestore),
    (error) => error instanceof AtomicDatabaseViewError && error.status === 400);
});

test('database view position validates indexes and canonicalizes after sibling IDs', () => {
  const request = command();
  request.position = { kind: 'after', view_id: randomUUID().toUpperCase() };
  const normalized = validateDefaultDatabaseViewRequest(request);
  assert.equal(normalized.position.view_id, request.position.view_id.toLowerCase());

  request.position = { kind: 'index', index: -1 };
  assert.throws(() => validateDefaultDatabaseViewRequest(request),
    (error) => error instanceof AtomicDatabaseViewError && error.status === 400);
});
