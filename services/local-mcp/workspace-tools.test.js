import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as Y from 'yjs';
import { JsonStore } from './store.js';
import { queryGridView, queryRows, ToolError } from './tool-query.js';
import { databaseAccess, executeExtended, runAudited, validateSchema } from './workspace-tools.js';
import { createCloudApi, toolFailure } from './server.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const user = '12345678-1234-4234-8234-123456789def';
const db = '12345678-1234-4234-8234-123456789aaa';
const target = '12345678-1234-4234-8234-123456789bbb';
const page = '12345678-1234-4234-8234-123456789ccc';
const row = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const base = '/api/workspace/' + ws;
const fields = [
  { id: 'name', name: 'نام', field_type: 'RichText' },
  { id: 'number', name: 'تعداد', field_type: 'Number' },
  { id: 'rel', name: 'کالا', field_type: 'Relation', type_option: { database_id: target } },
];
function fixture() {
  const calls = [];
  let locked = false;
  let writable = true;
  let numberOffset = 0;
  let nextRow = 999;
  const nativeRows = new Map();
  const nativeDatabases = new Map();
  function nativeCells(id) {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, nativeRows.get(id));
    const cells = doc.getMap('data').get('data').get('cells');
    const result = Object.fromEntries([...cells.entries()].map(([key, cell]) => {
      const value = cell.get('data');
      return [key, value instanceof Y.Array ? value.toArray() : value];
    }));
    doc.destroy();
    return result;
  }
  const states = new Map();
  for (const id of [db, target]) {
    const doc = new Y.Doc(), database = new Y.Map(), nativeFields = new Y.Map();
    doc.getMap('data').set('database', database);
    database.set('id', id); database.set('fields', nativeFields); database.set('views', new Y.Map());
    for (const item of fields) {
      const field = new Y.Map(), types = new Y.Map(), option = new Y.Map();
      const type = ({ RichText: 0, Number: 1, Relation: 10 })[item.field_type];
      nativeFields.set(item.id, field);
      field.set('id', item.id); field.set('name', item.name); field.set('ty', type); field.set('type_option', types);
      types.set(String(type), option);
      for (const [key, value] of Object.entries(item.type_option ?? {})) option.set(key, value);
    }
    states.set(id, Array.from(Y.encodeStateAsUpdate(doc)));
    doc.destroy();
  }
  const cloud = async (path, token, options = {}) => {
    calls.push({ path, method: options.method ?? 'GET', body: options.body });
    const url = new URL(path, 'http://cloud');
    if (url.pathname === '/api/user/profile') return { uuid: user, uid_string: '42' };
    if (url.pathname === '/api/workspace') return [{ workspace_id: ws, role: 'Owner' }];
    if (url.pathname.endsWith('/permission')) {
      const id = url.pathname.split('/').at(-2);
      return { object_id: id, collab_type: Number(url.searchParams.get('collab_type')), governing_view_id: page, can_read: true, can_write: writable };
    }
    if (url.pathname.endsWith('/folder')) return { view_id: url.searchParams.get('root_view_id'), access_level: writable ? 50 : 10, is_locked: locked };
    if (url.pathname.endsWith('/page-view/' + page)) return { view: { view_id: page, name: 'صفحه' } };
    if (url.pathname === base + '/database') return [{ id: db, views: [{ view_id: page }] }];
    if (url.pathname.endsWith('/fields')) return fields;
    const rowCollab = url.pathname.match(/\/v1\/[^/]+\/collab\/([^/]+)(\/web-update)?$/);
    if (rowCollab && nativeRows.has(rowCollab[1])) {
      const id = rowCollab[1];
      if (rowCollab[2] && options.method === 'POST') {
        const doc = new Y.Doc();
        Y.applyUpdate(doc, nativeRows.get(id));
        Y.applyUpdate(doc, Uint8Array.from(options.body.doc_state));
        nativeRows.set(id, Y.encodeStateAsUpdate(doc));
        doc.destroy();
        return null;
      }
      return { object_id: id, version: 0, doc_state: Array.from(nativeRows.get(id)) };
    }
    const collab = url.pathname.match(/\/collab\/([^/]+)$/);
    if (collab && url.searchParams.get('collab_type') === '1' && states.has(collab[1])) {
      return { object_id: collab[1], version: 0, doc_state: states.get(collab[1]) };
    }
    if (url.pathname.endsWith('/row') && options.method === 'POST') {
      const id = row(nextRow++), databaseId = url.pathname.split('/').at(-2);
      const doc = new Y.Doc(), data = new Y.Map();
      doc.getMap('data').set('data', data);
      data.set('id', id); data.set('database_id', databaseId); data.set('cells', new Y.Map());
      nativeRows.set(id, Y.encodeStateAsUpdate(doc));
      nativeDatabases.set(id, databaseId);
      doc.destroy();
      return id;
    }
    if (url.pathname.endsWith('/row')) return [
      ...Array.from({ length: 215 }, (_, i) => ({ id: row(i + 1) })),
      ...[...nativeRows.keys()].filter(id => nativeDatabases.get(id) === url.pathname.split('/').at(-2)).map(id => ({ id })),
    ];
    if (url.pathname.endsWith('/row/detail')) return url.searchParams.get('ids').split(',').map((id) => {
      const n = Number(id.slice(-12));
      return { id, cells: { 'نام': n % 2 ? 'کالا' : 'کالا جدید', 'تعداد': n + numberOffset } };
    });
    if (url.pathname.endsWith('/json')) {
      const id = url.pathname.split('/').at(-2);
      if (nativeRows.has(id)) {
        const values = nativeCells(id);
        return { collab: { data: { database_id: nativeDatabases.get(id),
          cells: values.rel ? { rel: { field_type: 10, data: values.rel } } : {} } } };
      }
      return { collab: { data: {
      database_id: db, cells: { rel: { field_type: 10, data: [row(1)] } },
      } } };
    }
    if (options.method === 'POST') return null;
    throw new Error('Unexpected fixture path: ' + path);
  };
  return { cloud, calls, nativeCells, setLocked: (v) => { locked = v; }, setWritable: (v) => { writable = v; }, change: () => { numberOffset++; } };
}

async function makeContext(t, f) {
  const dir = await mkdtemp(join(tmpdir(), 'hambaft-tools-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = await new JsonStore(join(dir, 'store.json')).open();
  return { cloud: f.cloud, token: 'test', workspaceId: ws, userId: user, scope: 'read write delete admin', store };
}

test('paginates more than 100 rows and detects changed filtered snapshots', async () => {
  const f = fixture();
  const options = { cloud: f.cloud, base, token: 'test' };
  const first = await queryRows({ ...options, args: { database_id: db, limit: 100 } });
  const second = await queryRows({ ...options, args: { database_id: db, limit: 100, cursor: first.next_cursor } });
  const third = await queryRows({ ...options, args: { database_id: db, limit: 100, cursor: second.next_cursor } });
  assert.equal(first.rows.length, 100);
  assert.equal(second.rows.length, 100);
  assert.equal(third.rows.length, 15);
  assert.equal(third.has_more, false);
  assert.equal(new Set([...first.rows, ...second.rows, ...third.rows].map((r) => r.id)).size, 215);
  const args = { database_id: db, limit: 10, search: 'کالا', filters: {
    operator: 'and', conditions: [{ field_id: 'number', operator: 'gte', value: 100 }],
  }, sorts: [{ field_id: 'number', direction: 'desc' }] };
  const filtered = await queryRows({ ...options, args });
  assert.equal(filtered.rows[0].cells['تعداد'], 215);
  f.change();
  await assert.rejects(queryRows({ ...options, args: { ...args, cursor: filtered.next_cursor } }), (e) => e.code === 'VERSION_CONFLICT');
});

test('creates mapped project and task rows and summarizes linked completion', async (t) => {
  const f = fixture(), ctx = await makeContext(t, f), writes = [];
  const cloud = async (path, token, options = {}) => {
    const url = new URL(path, 'http://cloud');
    if (url.pathname.endsWith('/row') && options.method === 'POST') writes.push(options.body);
    if (url.pathname.endsWith('/fields')) return [...fields, { id: 'done', name: 'انجام شد', field_type: 'Checkbox' }];
    if (url.pathname.endsWith('/row/detail')) return url.searchParams.get('ids').split(',').map((id) => ({
      id, cells: { 'نام': 'تسک', 'انجام شد': Number(id.slice(-12)) % 2 === 1 },
    }));
    return f.cloud(path, token, options);
  };
  const context = { ...ctx, cloud };
  const project = await executeExtended('create_project', { database_id: db, title_field_id: 'name', title: 'پروژه',
    idempotency_key: 'project-create-001' }, context);
  assert.equal(project.row_id, row(999)); assert.deepEqual(writes[0].cells, { name: 'پروژه' });
  const task = { database_id: db, title_field_id: 'name', title: 'تسک', project_database_id: target,
    project_row_id: row(1), project_relation_field_id: 'rel', idempotency_key: 'task-create-001' };
  await executeExtended('create_task', task, context);
  assert.deepEqual(writes[1].cells, { name: 'تسک' });
  assert.deepEqual(f.nativeCells(row(1000)).rel, [row(1)]);
  await executeExtended('create_subtask', { database_id: target, title_field_id: 'name', title: 'زیرتسک',
    parent_row_id: row(1), parent_relation_field_id: 'rel', idempotency_key: 'subtask-create-001' }, context);
  assert.deepEqual(writes[2].cells, { name: 'زیرتسک' });
  assert.deepEqual(f.nativeCells(row(1001)).rel, [row(1)]);
  await assert.rejects(executeExtended('create_task', { ...task, project_database_id: db }, context),
    (e) => e.code === 'INVALID_FIELD_TYPE');
  assert.equal(writes.length, 3);
  const summary = await executeExtended('get_project_summary', { project_database_id: target, project_row_id: row(1),
    task_database_id: db, project_relation_field_id: 'rel', completed_field_id: 'done' }, context);
  assert.equal(summary.total_tasks, 216); assert.equal(summary.completed_tasks, 108);
  assert.equal(summary.progress_percent, 50);
});

test('searches visible titles and authorized database views with bound cursors', async (t) => {
  const f = fixture(), ctx = await makeContext(t, f);
  const cloud = async (path, token, options) => {
    const url = new URL(path, 'http://cloud');
    if (url.pathname === base + '/folder') return { view_id: ws, children: [
      { view_id: page, parent_view_id: ws, name: 'كالا', layout: 1, children: [] },
      { view_id: db, parent_view_id: ws, name: 'کالاها', layout: 0, children: [] },
      { view_id: target, parent_view_id: ws, name: 'کالای محرمانه', layout: 0, children: [] },
    ] };
    if (url.pathname === base + '/database') return [
      { id: db, views: [{ view_id: page }, { view_id: db }] }, { id: target, views: [{ view_id: target }] },
    ];
    if (url.pathname.includes('/collab/' + target + '/permission')) return { object_id: target, collab_type: 1, can_read: false };
    return f.cloud(path, token, options);
  };
  const context = { ...ctx, cloud };
  const first = await executeExtended('search_pages', { query: 'کالا', limit: 1 }, context);
  assert.equal(first.total, 3); assert.ok(first.next_cursor);
  const second = await executeExtended('search_pages', { query: 'كالا', limit: 1, cursor: first.next_cursor }, context);
  assert.notEqual(first.results[0].page_id, second.results[0].page_id);
  await assert.rejects(executeExtended('search_pages', { query: 'دیگر', cursor: first.next_cursor }, context),
    (e) => e.code === 'VERSION_CONFLICT');
  const databases = await executeExtended('search_databases', { query: 'کالا' }, context);
  assert.deepEqual(databases.results.map((r) => r.database_id), [db]);
  const rows = await executeExtended('search_rows', { database_id: db, query: 'کالا', limit: 2 }, context);
  assert.equal(rows.rows.length, 2); assert.equal(rows.has_more, true);
});

test('traverses only authorized relation targets and pages relation searches', async (t) => {
  const f = fixture();
  const ctx = await makeContext(t, f);
  let denyTarget = false;
  const cloud = async (path, token, options = {}) => {
    if (path.includes('/collab/' + target + '/permission') && denyTarget) {
      return { object_id: target, collab_type: 1, can_read: false };
    }
    if (path.includes('/collab/') && path.includes('/json?')) {
      const id = path.split('/collab/')[1].split('/')[0];
      return { collab: { data: { database_id: db, cells: { rel: {
        field_type: 10, data: Number(id.slice(-12)) % 2 ? [row(1)] : [row(2)],
      } } } } };
    }
    return f.cloud(path, token, options);
  };
  const context = { ...ctx, cloud };
  const graph = await executeExtended('get_relation_graph', { database_id: db, depth: 2 }, context);
  assert.deepEqual(graph.database_ids, [db, target]);
  assert.equal(graph.edges.length, 2);
  denyTarget = true;
  const restricted = await executeExtended('get_relation_graph', { database_id: db }, context);
  assert.deepEqual(restricted.database_ids, [db]);
  assert.deepEqual(restricted.edges, []);
  await assert.rejects(executeExtended('search_by_relation', {
    database_id: db, field_id: 'rel', target_row_id: row(1),
  }, context), (e) => e.code === 'PERMISSION_DENIED');
  denyTarget = false;
  const args = { database_id: db, field_id: 'rel', target_row_id: row(1), limit: 3 };
  const first = await executeExtended('search_by_relation', args, context);
  assert.deepEqual(first.rows.map((r) => r.id), [row(1), row(3)]);
  assert.equal(first.scanned, 3);
  const next = await executeExtended('search_by_relation', { ...args, cursor: first.next_cursor }, context);
  assert.deepEqual(next.rows.map((r) => r.id), [row(5)]);
  await assert.rejects(executeExtended('search_by_relation', {
    ...args, target_row_id: row(2), cursor: first.next_cursor,
  }, context), (e) => e.code === 'VALIDATION_ERROR');
});

test('queries saved grid order and sorts and rejects unsupported saved filters', async () => {
  const f = fixture();
  const view = { id: page, layout: 0, filters: [], groups: [], sorts: [{ field_id: 'number', condition: 1 }],
    row_orders: [{ id: row(1) }, { id: row(3) }, { id: row(2) }, { id: row(4), is_deleted: true }] };
  const context = { cloud: f.cloud, base, token: 'test', databaseId: db, view, args: { limit: 2 } };
  const first = await queryGridView(context);
  assert.deepEqual(first.rows.map((r) => r.id), [row(3), row(2)]);
  const next = await queryGridView({ ...context, args: { limit: 2, cursor: first.next_cursor } });
  assert.deepEqual(next.rows.map((r) => r.id), [row(1)]);
  f.change();
  await assert.rejects(queryGridView({ ...context, args: { cursor: first.next_cursor } }), (e) => e.code === 'VERSION_CONFLICT');
  await assert.rejects(queryGridView({ ...context, view: { ...view, filters: [{}] } }), (e) => e.code === 'UNSUPPORTED_CAPABILITY');
});

test('queries nested saved grid filters with mixed operators', async () => {
  const f = fixture();
  const leaf = (condition, content) => ({ filter_type: 2, field_id: 'number', ty: 1, condition, content });
  const view = { id: page, layout: 0, groups: [], sorts: [],
    row_orders: [1, 2, 3, 4].map((n) => ({ id: row(n) })),
    filters: [{ filter_type: 1, children: [leaf(0, '1'), {
      filter_type: 0, children: [leaf(2, '2'), leaf(5, '3')],
    }] }] };
  const result = await queryGridView({ cloud: f.cloud, base, token: 'test', databaseId: db, view, args: {} });
  assert.deepEqual(result.rows.map((r) => r.id), [row(1), row(3)]);
});

test('queries saved select filters using the web option names and IDs', async () => {
  const options = [{ id: 'todo', name: 'جدید' }, { id: 'done', name: 'تمام' }];
  const selectFields = [
    { id: 'phase', name: 'وضعیت', field_type: 'SingleSelect', type_option: { content: { options } } },
    { id: 'tags', name: 'برچسب', field_type: 'MultiSelect', type_option: { content: { options } } },
  ];
  const cloud = async (path) => {
    if (path.endsWith('/fields')) return selectFields;
    const url = new URL(path, 'http://cloud');
    return url.searchParams.get('ids').split(',').map((id) => ({ id, cells: {
      'وضعیت': id === row(1) ? 'تمام' : 'جدید', 'برچسب': id === row(1) ? options : [],
    } }));
  };
  const leaf = (field_id, ty, condition, content) => ({ filter_type: 2, field_id, ty, condition, content });
  const view = { id: page, layout: 0, groups: [], sorts: [], row_orders: [1, 2].map(n => ({ id: row(n) })),
    filters: [{ filter_type: 0, children: [leaf('phase', 3, 0, 'done'), leaf('tags', 4, 2, 'todo')] }] };
  const context = { cloud, base, token: 'test', databaseId: db, view, args: {} };
  assert.deepEqual((await queryGridView(context)).rows.map(r => r.id), [row(1)]);
  const empty = { ...view, filters: [leaf('tags', 4, 4)] };
  assert.deepEqual((await queryGridView({ ...context, view: empty })).rows.map(r => r.id), [row(2)]);
  const excludes = { ...view, filters: [leaf('tags', 4, 3, 'done')] };
  assert.deepEqual((await queryGridView({ ...context, view: excludes })).rows.map(r => r.id), [row(2)]);
});

test('queries person filters from the cloud cell encoding', async () => {
  const person = '12345678-1234-4234-8234-123456789eee';
  const cloud = async (path) => {
    if (path.endsWith('/fields')) return [{ id: 'owner', name: 'مسئول', field_type: 'Person' }];
    const ids = new URL(path, 'http://cloud').searchParams.get('ids').split(',');
    return ids.map(id => ({ id, cells: { 'مسئول': JSON.stringify({ field_type: 15, data: JSON.stringify(id === row(1) ? [person] : []) }) } }));
  };
  const view = { id: page, layout: 0, groups: [], sorts: [], row_orders: [1, 2].map(n => ({ id: row(n) })),
    filters: [{ filter_type: 2, field_id: 'owner', ty: 15, condition: 0, content: JSON.stringify([person]) }] };
  const context = { cloud, base, token: 'test', databaseId: db, view, args: {} };
  assert.deepEqual((await queryGridView(context)).rows.map(r => r.id), [row(1)]);
  assert.deepEqual((await queryGridView({ ...context, view: { ...view, filters: [{ ...view.filters[0], condition: 2 }] } })).rows.map(r => r.id), [row(2)]);
});

test('queries relative dates with ISO weeks, month clamping and day-bound cursors', async () => {
  const dates = ['2024-03-31', '2024-03-25', '2024-04-01', '2024-02-29'];
  const cloud = async (path) => {
    if (path.endsWith('/fields')) return [{ id: 'date', name: 'تاریخ', field_type: 'DateTime' }];
    const ids = new URL(path, 'http://cloud').searchParams.get('ids').split(',');
    return ids.map(id => ({ id, cells: { 'تاریخ': { start: dates[Number(id.slice(-12)) - 1] + 'T12:00:00Z' } } }));
  };
  const view = { id: page, layout: 0, groups: [], sorts: [], row_orders: [1, 2, 3, 4].map(n => ({ id: row(n) })),
    filters: [{ filter_type: 2, field_id: 'date', ty: 2, condition: 19 }] };
  const context = { cloud, base, token: 'test', databaseId: db, view, now: Date.parse('2024-03-31T12:00:00Z'), args: { time_zone: 'UTC', limit: 1 } };
  const first = await queryGridView(context);
  assert.equal(first.total, 2);
  await assert.rejects(queryGridView({ ...context, now: Date.parse('2024-04-01T12:00:00Z'),
    args: { ...context.args, cursor: first.next_cursor } }), e => e.code === 'VERSION_CONFLICT');
  const relative = { ...view, filters: [{ filter_type: 2, field_id: 'date', ty: 2, condition: 29,
    content: '{"relative_direction":"past","relative_amount":1,"relative_unit":"month"}' }] };
  const result = await queryGridView({ ...context, view: relative, args: { time_zone: 'UTC' } });
  assert.deepEqual(result.rows.map(r => r.id), [row(1), row(2), row(4)]);
  const yesterday = { ...view, filters: [{ filter_type: 2, field_id: 'date', ty: 2, condition: 17 }] };
  assert.equal((await queryGridView({ ...context, view: yesterday })).total, 0);
});

test('queries date filters by the requested local day and validates timezone', async () => {
  const cloud = async (path) => {
    if (path.endsWith('/fields')) return [{ id: 'date', name: 'تاریخ', field_type: 'DateTime' }];
    const ids = new URL(path, 'http://cloud').searchParams.get('ids').split(',');
    return ids.map(id => ({ id, cells: { 'تاریخ': id === row(1)
      ? { start: '2024-01-01T22:00:00+00:00', end: '2024-01-03T22:00:00+00:00' }
      : { start: null, end: null } } }));
  };
  const view = { id: page, layout: 0, groups: [], sorts: [], row_orders: [1, 2].map(n => ({ id: row(n) })),
    filters: [{ filter_type: 2, field_id: 'date', ty: 2, condition: 0, content: '{"timestamp":1704153600}' }] };
  const context = { cloud, base, token: 'test', databaseId: db, view, args: {} };
  await assert.rejects(queryGridView(context), e => e.code === 'VALIDATION_ERROR');
  await assert.rejects(queryGridView({ ...context, args: { time_zone: 'Invalid/Zone' } }), e => e.code === 'VALIDATION_ERROR');
  assert.deepEqual((await queryGridView({ ...context, args: { time_zone: 'Asia/Tehran' } })).rows.map(r => r.id), [row(1)]);
  assert.deepEqual((await queryGridView({ ...context, args: { time_zone: 'UTC' } })).rows.map(r => r.id), []);
  const endView = { ...view, filters: [{ filter_type: 2, field_id: 'date', ty: 2, condition: 14 }] };
  assert.deepEqual((await queryGridView({ ...context, view: endView })).rows.map(r => r.id), [row(2)]);
});

test('queries relation filters only after target authorization without exposing extra relations', async () => {
  const f = fixture();
  const cloud = async (path, token, options) => {
    if (path.includes('/json?collab_type=4')) {
      const id = path.split('/').at(-2);
      return { collab: { data: { database_id: db, cells: { rel: { field_type: 10, data: id === row(1) ? [row(9)] : [] } } } } };
    }
    return f.cloud(path, token, options);
  };
  const view = { id: page, layout: 0, groups: [], sorts: [], row_orders: [1, 2].map(n => ({ id: row(n) })),
    filters: [{ filter_type: 2, field_id: 'rel', ty: 10, condition: 2, content: JSON.stringify([row(9)]) }] };
  const context = { cloud, base, token: 'test', databaseId: db, view, args: {} };
  await assert.rejects(queryGridView(context), e => e.code === 'UNSUPPORTED_CAPABILITY');
  let authorized = 0;
  const result = await queryGridView({ ...context, authorizeDatabase: async (_cloud, _token, _base, id) => {
    assert.equal(id, target); authorized++;
  } });
  assert.equal(authorized, 1);
  assert.deepEqual(result.rows.map(r => r.id), [row(1)]);
  assert.equal(result.rows[0].relations, undefined);
});

test('paginates more than 100 rows without missing or repeating IDs', async () => {
  const refs = Array.from({ length: 205 }, (_, i) => ({ id: 'row-' + i }));
  const cloud = async (path) => {
    const url = new URL(path, 'http://cloud');
    if (url.pathname.endsWith('/row/detail')) return url.searchParams.get('ids').split(',').map((id) => ({ id, cells: {} }));
    if (url.pathname.endsWith('/row')) return refs;
    if (url.pathname.endsWith('/fields')) return [];
    throw Error('unexpected path');
  };
  const ids = [];
  let cursor;
  do {
    const page = await queryRows({ cloud, base, token: 'test', args: { database_id: db, limit: 100, cursor } });
    ids.push(...page.rows.map((r) => r.id));
    cursor = page.next_cursor;
  } while (cursor);
  assert.deepEqual(ids, refs.map((r) => r.id));
});

test('reads relation cells through authorized collabs and validates relation writes', async (t) => {
  const f = fixture();
  const ctx = await makeContext(t, f);
  const result = await executeExtended('query_database', { database_id: db, limit: 2, include_relations: true }, ctx);
  assert.deepEqual(result.rows[0].relations.rel, [row(1)]);
  const schema = await executeExtended('get_relation_schema', { database_id: db, field_id: 'rel' }, ctx);
  assert.equal(schema.target_database_id, target);
  const related = await executeExtended('list_related_rows', { database_id: db, row_id: row(2), field_id: 'rel' }, ctx);
  assert.equal(related.rows[0].id, row(1));
  await assert.rejects(executeExtended('get_relation_schema', { database_id: db, field_id: 'number' }, ctx),
    (e) => e.code === 'VALIDATION_ERROR');
  const created = await executeExtended('create_database_row', {
    database_id: db, cells: { name: 'آزمایش', number: 2, rel: [row(1)] }, idempotency_key: 'create-row-1',
  }, ctx);
  assert.equal(created.row_id, row(999));
  assert.equal(f.calls.find((c) => c.method === 'POST' && c.path.endsWith('/row')).body.cells.rel, undefined);
  assert.deepEqual(f.nativeCells(row(999)).rel, [row(1)]);
  await assert.rejects(executeExtended('create_database_row', {
    database_id: db, cells: { rel: [target] }, idempotency_key: 'create-row-2',
  }, ctx), (e) => e.code === 'RESOURCE_NOT_FOUND');
  await assert.rejects(executeExtended('create_database_row', {
    database_id: db, cells: { number: 'bad' }, idempotency_key: 'create-row-3',
  }, ctx), (e) => e.code === 'INVALID_FIELD_TYPE');
});

test('creates linked views using the web payload and verifies the returned identity', async (t) => {
  const f = fixture();
  const ctx = await makeContext(t, f);
  const parent = '12345678-1234-4234-8234-123456789ddd';
  const cloud = async (path, token, options = {}) => {
    if (path.endsWith('/page-view/' + page)) return { view: { parent_view_id: parent, extra: { embedded: true } } };
    if (path.endsWith('/database-view')) {
      assert.deepEqual(options.body, { parent_view_id: parent, database_id: db, embedded: true, layout: 2, name: 'برد' });
      return { view_id: target, database_id: db };
    }
    return f.cloud(path, token, options);
  };
  const result = await executeExtended('create_database_view', { view_id: page, name: 'برد', layout: 'board', idempotency_key: 'view-create-1' }, { ...ctx, cloud });
  assert.equal(result.view_id, target);
});

test('reads history and checks comment permission before replying or resolving', async (t) => {
  const f = fixture();
  const ctx = await makeContext(t, f);
  let canComment = false;
  const writes = [];
  const cloud = async (path, token, options = {}) => {
    if (path.endsWith('/page-view/' + page)) return { view: { view_id: page, layout: 0, is_locked: false } };
    if (path.includes('/permission?collab_type=0')) return { object_id: page, collab_type: 0, can_read: true, can_comment: canComment };
    if (path.includes('/inline-comment')) {
      if (options.method) writes.push({ path, ...options });
      return options.method ? { comment_id: target } : { comments: [], has_more: false, next_offset: null };
    }
    if (path.includes('/history?')) return [{ version: target, changed_at: '2026-12-01T00:00:00Z' }];
    return f.cloud(path, token, options);
  };
  const context = { ...ctx, cloud };
  assert.equal((await executeExtended('list_database_history', { database_id: db }, context)).versions.length, 1);
  assert.equal((await executeExtended('list_inline_comments', { page_id: page }, context)).has_more, false);
  const reply = { page_id: page, comment_id: target, content: 'پاسخ', idempotency_key: 'reply-001' };
  await assert.rejects(executeExtended('reply_inline_comment', reply, context), (e) => e.code === 'PERMISSION_DENIED');
  canComment = true;
  await executeExtended('reply_inline_comment', reply, context);
  await executeExtended('resolve_inline_comment', { page_id: page, comment_id: target, resolved: true, idempotency_key: 'resolve-001' }, context);
  assert.equal(writes[0].body.reply_comment_id, target);
  assert.equal(writes[1].body.is_resolved, true);
});

test('preserves page metadata when changing a cover and rejects a stale revision', async (t) => {
  const f = fixture();
  const ctx = await makeContext(t, f);
  let extra = { is_pinned: true };
  let writes = 0;
  const cloud = async (path, token, options = {}) => {
    if (path.endsWith('/page-view/' + page)) return { view: { view_id: page, name: 'صفحه', extra } };
    if (path.endsWith('/update-extra')) { writes++; extra = JSON.parse(options.body.extra); return null; }
    return f.cloud(path, token, options);
  };
  const context = { ...ctx, cloud };
  const { revision } = await executeExtended('get_page', { page_id: page, include_revision: true }, context);
  const args = { page_id: page, cover: { type: 'color', value: '#123456' }, expected_revision: revision, idempotency_key: 'cover-001' };
  await executeExtended('set_page_cover', args, context);
  assert.equal(extra.is_pinned, true);
  assert.equal(extra.cover.value, '#123456');
  await assert.rejects(executeExtended('set_page_cover', args, context), (e) => e.code === 'VERSION_CONFLICT');
  assert.equal(writes, 1);
});

test('validates bulk updates before any write', async (t) => {
  const f = fixture();
  const ctx = await makeContext(t, f);
  const cloud = async (path, token, options) => path === '/api/user/profile' ? { uuid: user, uid_string: '42' } : f.cloud(path, token, options);
  await assert.rejects(executeExtended('bulk_update_database_rows', {
    database_id: db, rows: [{ row_id: row(1), cells: { number: 'نامعتبر' }, expected_revision: 'a'.repeat(64) }],
    idempotency_key: 'bulk-update-1',
  }, { ...ctx, cloud }), (e) => e.code === 'INVALID_FIELD_TYPE');
  assert.equal(f.calls.filter((c) => c.method === 'POST').length, 0);
});

test('denies locked and read-only writes before mutation', async (t) => {
  const f = fixture();
  const ctx = await makeContext(t, f);
  f.setLocked(true);
  await assert.rejects(databaseAccess(f.cloud, 'test', base, db, true), (e) => e.code === 'PERMISSION_DENIED');
  await assert.rejects(executeExtended('update_page', { page_id: page, name: 'تغییر', idempotency_key: 'update-page-1' }, ctx),
    (e) => e.code === 'PERMISSION_DENIED');
  f.setLocked(false);
  f.setWritable(false);
  await assert.rejects(databaseAccess(f.cloud, 'test', base, db, true), (e) => e.code === 'PERMISSION_DENIED');
  assert.equal(f.calls.filter((c) => c.method !== 'GET').length, 0);
});

test('validates every bulk row before starting writes', async (t) => {
  const f = fixture();
  const ctx = await makeContext(t, f);
  const args = { database_id: db, rows: [{ cells: { name: 'اول' } }, { cells: { number: 'نامعتبر' } }], idempotency_key: 'bulk-create-1' };
  await assert.rejects(executeExtended('bulk_create_database_rows', args, ctx), (e) => e.code === 'INVALID_FIELD_TYPE');
  assert.equal(f.calls.filter((c) => c.method === 'POST').length, 0);
  const result = await executeExtended('bulk_create_database_rows', { ...args, rows: [{ cells: { name: 'اول' } }, { cells: { number: 2 } }] }, ctx);
  assert.equal(result.row_ids.length, 2);
});

test('records a Cloud folder denial before row writes and permits the same request after access is restored', async (t) => {
  const f = fixture();
  const ctx = await makeContext(t, f);
  let denied = true;
  const cloudFailure = createCloudApi({ cloudBaseUrl: 'http://cloud' }, async () =>
    Response.json({ code: 1012, message: 'Not enough permissions' }));
  ctx.cloud = (path, token, options) => denied && (path.includes('/folder?') || path.includes('/page-view/'))
    ? cloudFailure(path, token, options) : f.cloud(path, token, options);
  const args = { database_id: db, rows: [{ cells: { name: 'اول' } }], idempotency_key: 'bulk-denied-1' };
  let operationId;
  await assert.rejects(runAudited('bulk_create_database_rows', args, ctx,
    () => executeExtended('bulk_create_database_rows', args, ctx)), (error) => {
    const failure = toolFailure(error);
    operationId = failure.details.operation_id;
    assert.equal(failure.code, 'PERMISSION_DENIED');
    assert.equal(failure.details.stage, 'folder_read');
    assert.equal(failure.details.method, 'GET');
    assert.equal(failure.details.cloud_code, 1012);
    return true;
  });
  const status = await executeExtended('get_operation_status', { operation_id: operationId }, ctx);
  assert.equal(status.status, 'failed');
  assert.equal(status.error_code, 'PERMISSION_DENIED');
  const reconciliation = await executeExtended('reconcile_operation', { operation_id: operationId }, ctx);
  assert.equal(reconciliation.reconciliation, 'not_applied');
  assert.equal(f.calls.filter((call) => call.method === 'POST').length, 0);
  denied = false;
  const result = await runAudited('bulk_create_database_rows', args, ctx,
    () => executeExtended('bulk_create_database_rows', args, ctx));
  assert.equal(result.operationId, operationId);
  assert.equal(result.data.row_ids.length, 1);
  const applied = await executeExtended('reconcile_operation', { operation_id: operationId }, ctx);
  assert.equal(applied.reconciliation, 'applied');
  assert.deepEqual(applied.confirmed_row_ids, result.data.row_ids);
  f.setLocked(true);
  await assert.rejects(runAudited('bulk_create_database_rows', args, ctx,
    () => executeExtended('bulk_create_database_rows', args, ctx)), (error) => error.code === 'PERMISSION_DENIED');
});

test('previews a board row through its page view after a folder denial', async (t) => {
  const f = fixture();
  const ctx = await makeContext(t, f);
  const denied = createCloudApi({ cloudBaseUrl: 'http://cloud' }, async () =>
    Response.json({ code: 1012, message: 'Not enough permissions' }));
  ctx.cloud = (path, token, options) => {
    const url = new URL(path, 'http://cloud');
    if (url.pathname.endsWith('/folder')) return denied(path, token, options);
    if (url.pathname.endsWith('/page-view/' + page))
      return Promise.resolve({ view: { view_id: page, layout: 2, is_locked: false } });
    return f.cloud(path, token, options);
  };
  const result = await executeExtended('preview_create_database_row', { database_id: db, cells: { name: 'مقاله' } }, ctx);
  assert.equal(result.valid, true);
  assert.equal(result.writes, false);
  assert.equal(f.calls.filter((call) => call.method !== 'GET').length, 0);
});

test('keeps confirmed row IDs when a later create has an uncertain outcome', async (t) => {
  const f = fixture();
  const ctx = await makeContext(t, f);
  let creates = 0;
  ctx.cloud = async (path, token, options) => {
    const result = await f.cloud(path, token, options);
    if (path.endsWith('/row') && options?.method === 'POST' && ++creates === 2)
      throw new Error('response lost after create');
    return result;
  };
  const args = { database_id: db, rows: [{ cells: { name: 'اول' } }, { cells: { name: 'دوم' } }],
    idempotency_key: 'bulk-uncertain-1' };
  let operationId, confirmed;
  await assert.rejects(runAudited('bulk_create_database_rows', args, ctx,
    () => executeExtended('bulk_create_database_rows', args, ctx)), (error) => {
    assert.equal(error.code, 'PARTIAL_FAILURE');
    operationId = error.details.operation_id;
    confirmed = error.details.confirmed_row_ids;
    return true;
  });
  const reconciliation = await executeExtended('reconcile_operation', { operation_id: operationId }, ctx);
  assert.equal(reconciliation.status, 'unknown');
  assert.equal(reconciliation.reconciliation, 'manual_review_required');
  assert.deepEqual(reconciliation.confirmed_row_ids, confirmed);
  assert.deepEqual(reconciliation.unconfirmed_row_indexes, [1]);
  await assert.rejects(runAudited('bulk_create_database_rows', args, ctx,
    () => executeExtended('bulk_create_database_rows', args, ctx)), (error) => error.code === 'VERSION_CONFLICT');
  assert.equal(creates, 2);
});

test('reserves idempotency keys, rejects changed requests and records uncertain outcomes', async (t) => {
  const f = fixture();
  const ctx = await makeContext(t, f);
  const args = { page_id: page, name: 'جدید', idempotency_key: 'update-page-2' };
  let writes = 0;
  const first = await runAudited('update_page', args, ctx, async () => { writes++; return { page_id: page }; });
  const replay = await runAudited('update_page', args, ctx, async () => { writes++; });
  assert.equal(writes, 1);
  assert.equal(replay.replayed, true);
  assert.equal(first.operationId, replay.operationId);
  f.setLocked(true);
  await assert.rejects(runAudited('update_page', args, ctx, async () => {}), (e) => e.code === 'PERMISSION_DENIED');
  f.setLocked(false);
  await assert.rejects(runAudited('update_page', { ...args, name: 'دیگر' }, ctx, async () => {}), (e) => e.code === 'VERSION_CONFLICT');
  const uncertain = { ...args, idempotency_key: 'update-page-3' };
  await assert.rejects(runAudited('update_page', uncertain, ctx, async () => { throw new Error('timeout'); }));
  await assert.rejects(runAudited('update_page', uncertain, ctx, async () => {}), (e) => e.code === 'VERSION_CONFLICT');
});

test('destructive previews are user-bound, single-use and recoverable', async (t) => {
  const f = fixture();
  const ctx = await makeContext(t, f);
  const preview = await executeExtended('preview_changes', { operation: 'delete_page', page_id: page }, ctx);
  const args = { preview_id: preview.preview_id, confirm: true, idempotency_key: 'delete-page-1' };
  await assert.rejects(executeExtended('apply_changes', args, { ...ctx, userId: target }), (e) => e.code === 'VERSION_CONFLICT');
  await assert.rejects(executeExtended('apply_changes', { ...args, confirm: false }, ctx), (e) => e.code === 'VALIDATION_ERROR');
  const applied = await runAudited('apply_changes', args, ctx, () => executeExtended('apply_changes', args, ctx));
  assert.equal(applied.data.trashed, true);
  await assert.rejects(executeExtended('apply_changes', args, ctx), (e) => e.code === 'VERSION_CONFLICT');
  const rollback = await executeExtended('rollback_changes', { operation_id: applied.operationId, confirm: true, idempotency_key: 'restore-page-1' }, ctx);
  assert.equal(rollback.restored, true);
  await assert.rejects(executeExtended('rollback_changes', { operation_id: applied.operationId, confirm: true, idempotency_key: 'restore-page-2' }, ctx),
    (e) => e.code === 'VERSION_CONFLICT');
});

test('rejects unexpected arguments and unsafe types', () => {
  assert.throws(() => validateSchema({ type: 'object', additionalProperties: false, properties: {} }, { extra: true }), ToolError);
  assert.throws(() => validateSchema({ type: 'string', format: 'uuid' }, 'not-a-uuid'), ToolError);
});

test('Search Console tools use the scoped internal service and preserve read/write boundaries', async () => {
  const calls = [];
  const context = {
    cloud: async (path) => path.startsWith('/api/workspace?') ? [{ workspace_id: ws, role: 'Owner' }] : null,
    token: 'user-token', workspaceId: ws, userId: user, agentsUrl: 'http://hambaft_agents:8030',
    agentsFetch: async (url, options) => { calls.push({ url: String(url), options }); return Response.json({ ok: true }); },
  };
  assert.deepEqual(await executeExtended('search_console_list_connections', {}, context), { ok: true });
  assert.equal(calls[0].url, 'http://hambaft_agents:8030/agent-api/w/' + ws + '/search-console/connections');
  assert.equal(calls[0].options.headers.authorization, 'Bearer user-token');
  await executeExtended('search_console_sync_now', { syncId: db, confirm: true, idempotency_key: 'sync-test-001' }, context);
  assert.deepEqual(JSON.parse(calls[1].options.body), { confirm: true, run: true });
  await assert.rejects(executeExtended('search_console_list_connections', {}, { ...context, agentsUrl: 'http://example.test:8030' }),
    (error) => error.code === 'UNSUPPORTED_CAPABILITY');
});

test('Search Console replay checks that the current user can still read the sync', async (t) => {
  const f = fixture();
  const ctx = await makeContext(t, f);
  let visible = true;
  let writes = 0;
  const context = {
    ...ctx,
    agentsUrl: 'http://hambaft_agents:8030',
    agentsFetch: async () => Response.json(visible ? [{ id: db, enabled: true }] : []),
  };
  const args = { syncId: db, confirm: true, idempotency_key: 'gsc-replay-001' };
  const execute = async () => { writes++; return { id: db, enabled: true }; };
  await runAudited('search_console_sync_now', args, context, execute);
  const replay = await runAudited('search_console_sync_now', args, context, execute);
  assert.equal(replay.replayed, true);
  assert.equal(replay.data.id, db);
  visible = false;
  await assert.rejects(runAudited('search_console_sync_now', args, context, execute),
    (error) => error.code === 'RESOURCE_NOT_FOUND');
  assert.equal(writes, 1);
});
