import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { inspectDatabaseIntegrity, restoreDatabaseView } from './database-integrity.js';
import { mutateNativeDatabase, readNativeDatabase } from './native-database.js';
import { parseSimpleMarkdown, appendNativeBlocks, readNativeRichText } from './native-document.js';
import { describeRowFields, markNativeSubtable, validateRowLayout } from './row-details.js';
import { executeExtended } from './workspace-tools.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const db = '12345678-1234-4234-8234-123456789aaa';
const view = '12345678-1234-4234-8234-123456789bbb';
const other = '12345678-1234-4234-8234-123456789ccc';
const base = '/api/workspace/' + ws;

function fixture() {
  const doc = new Y.Doc(), database = new Y.Map(), fields = new Y.Map(), views = new Y.Map();
  doc.getMap('data').set('database', database);
  database.set('id', db); database.set('fields', fields); database.set('views', views);
  const metas = new Y.Map(); database.set('metas', metas); metas.set('iid', view);
  for (const [id, ty] of [['title', 0], ['rel', 10]]) {
    const f = new Y.Map(), types = new Y.Map(), options = new Y.Map();
    fields.set(id, f); f.set('id', id); f.set('name', id); f.set('ty', ty);
    f.set('type_option', types); types.set(String(ty), options);
    if (ty === 10) options.set('database_id', db);
  }
  for (const id of [view, other]) {
    const v = new Y.Map(); views.set(id, v);
    for (const [key, val] of Object.entries({ id, database_id: db, layout: 0 })) v.set(key, val);
    v.set('field_orders', new Y.Array()); v.set('field_settings', new Y.Map()); v.set('row_orders', new Y.Array());
  }
  let writes = 0, trashed = true, extra = {};
  const cloud = async (path, token, options = {}) => {
    const url = new URL(path, 'http://cloud'), p = url.pathname;
    if (p === '/api/workspace') return [{ workspace_id: ws, role: 'Owner' }];
    if (p.endsWith('/permission')) return { object_id: db, collab_type: 1, governing_view_id: view, can_read: true, can_write: true };
    if (p.endsWith('/folder')) return { view_id: url.searchParams.get('root_view_id'), access_level: 50 };
    if (p === base + '/trash') return { views: trashed ? [{ view_id: other }] : [] };
    if (p.endsWith('/restore-from-trash')) { trashed = false; writes++; return null; }
    if (p.endsWith('/update-extra-if-unchanged')) {
      assert.deepEqual(options.body.expected_extra, extra); extra = options.body.extra; writes++; return null;
    }
    if (p.startsWith(base + '/page-view/')) {
      const id = p.split('/').at(-1);
      if (id === other && trashed) { const error = Error('not found'); error.upstreamStatus = 404; throw error; }
      return { view: { view_id: id, extra } };
    }
    if (p.endsWith('/web-update')) { writes++; Y.applyUpdate(doc, Uint8Array.from(options.body.doc_state)); return null; }
    if (p.includes('/collab/')) return { object_id: db, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(doc)) };
    throw Error('Unexpected request ' + p);
  };
  const store = { update: async (fn) => { store.state ??= {}; return fn(store.state); }, read: async (fn) => fn(store.state ?? {}) };
  const native = { cloud, token: 'test', workspaceId: ws, databaseId: db, store, userId: 'user' };
  return { doc, database, cloud, native, store, context: { cloud, token: 'test', workspaceId: ws, userId: 'user', store },
    writes: () => writes };
}

async function revision(native) {
  const state = await readNativeDatabase(native);
  try { return state.revision; } finally { state.doc.destroy(); }
}

test('preserves existing views and restores only a verified trashed view', async (t) => {
  const f = fixture(); t.after(() => f.doc.destroy());
  const before = await revision(f.native);
  await assert.rejects(mutateNativeDatabase(f.native, before, (s) => s.database.get('views').delete(view)),
    (e) => e.code === 'VERSION_CONFLICT');
  assert.equal(f.writes(), 0);
  const report = await inspectDatabaseIntegrity(f.native);
  assert.equal(report.governing_view_id, view);
  assert.equal(report.views.find((v) => v.view_id === other).folder_state, 'missing_or_inaccessible');
  await assert.rejects(restoreDatabaseView(f.native, { view_id: other, expected_revision: before, confirm: false }),
    (e) => e.code === 'VALIDATION_ERROR');
  await assert.rejects(restoreDatabaseView(f.native, { view_id: view, expected_revision: before, confirm: true }),
    (e) => e.code === 'RESOURCE_NOT_FOUND');
  await restoreDatabaseView(f.native, { view_id: other, expected_revision: before, confirm: true, idempotency_key: 'restore-1' });
  assert.equal(f.writes(), 1);
  assert.equal(f.database.get('views').size, 2);
});

test('marks a real relation and persists shared row page tabs with revision checks', async (t) => {
  const f = fixture(); t.after(() => f.doc.destroy());
  const rev = await revision(f.native);
  await executeExtended('create_subtable_field', { database_id: db, relation_field_id: 'rel',
    expected_revision: rev, idempotency_key: 'mark-subtable-1' }, f.context);
  const state = await readNativeDatabase(f.native);
  try { assert.equal(describeRowFields(state).find((f) => f.id === 'rel').subtable, true); }
  finally { state.doc.destroy(); }
  const layout = await executeExtended('get_row_detail_layout', { database_id: db }, f.context);
  const next = await executeExtended('set_row_detail_tabs', { database_id: db, expected_revision: layout.revision,
    groups: [{ id: 'tab', name: 'اطلاعات', fields: [] }], linked_databases: ['rel'], idempotency_key: 'tabs-update-1' }, f.context);
  assert.equal(next.layout.structure, 'tabbed');
  assert.deepEqual((await executeExtended('get_row_detail_layout', { database_id: db }, f.context)).layout, next.layout);
  await assert.rejects(executeExtended('set_row_detail_width', { database_id: db, width: 'full',
    expected_revision: layout.revision, idempotency_key: 'tabs-stale-1' }, f.context), (e) => e.code === 'VERSION_CONFLICT');
});

test('rejects duplicate layout fields and invalid subtable references', () => {
  const layout = { version: 1, structure: 'tabbed', pinned: ['rel'], details: ['rel'], groups: [],
    linked_databases: [], discussions: true, full_width: false };
  assert.throws(() => validateRowLayout(layout, [{ id: 'rel', type: 10, subtable: true }]),
    (e) => e.code === 'VALIDATION_ERROR');
  assert.throws(() => validateRowLayout({ ...layout, pinned: [], details: [], linked_databases: ['missing'] }, []),
    (e) => e.code === 'VALIDATION_ERROR');
});

test('maps formatted Markdown into native text and rejects unsafe links', () => {
  const doc = new Y.Doc(), blocks = doc.getMap('blocks'), children = doc.getMap('children'),
    texts = doc.getMap('texts'), root = new Y.Array();
  children.set('root', root);
  const state = { doc, blocks, children, texts, rootId: 'root', rootChildren: root };
  const rootBlock = new Y.Map(); blocks.set('root', rootBlock); rootBlock.set('children', 'root'); rootBlock.set('ty', 'page');
  try {
    const ids = appendNativeBlocks(state, parseSimpleMarkdown('# عنوان\n\nمتن **مهم** و [پیوند](https://example.com)', { inline: true }));
    assert.deepEqual(readNativeRichText(state, ids[1]).filter((r) => r.attributes?.bold).map((r) => r.text), ['مهم']);
    assert.deepEqual(readNativeRichText(state, ids[1]).filter((r) => r.attributes?.href).map((r) => r.attributes.href), ['https://example.com']);
    assert.throws(() => parseSimpleMarkdown('[پیوند](javascript:alert)', { inline: true }), (e) => e.code === 'VALIDATION_ERROR');
  } finally { doc.destroy(); }
});

test('operation status is restricted to the current user and workspace', async (t) => {
  const f = fixture(); t.after(() => f.doc.destroy());
  const id = 'a'.repeat(64);
  f.store.state = { operations: { [id]: { userId: 'user', workspaceId: ws, name: 'create_database_row', status: 'unknown', started: 1 } } };
  assert.equal((await executeExtended('get_operation_status', { operation_id: id }, f.context)).status, 'unknown');
  assert.equal((await executeExtended('list_failed_operations', {}, f.context)).operations.length, 1);
  await assert.rejects(executeExtended('get_operation_status', { operation_id: id }, { ...f.context, userId: 'other' }),
    (e) => e.code === 'RESOURCE_NOT_FOUND');
});
