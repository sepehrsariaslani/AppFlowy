import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { readNativeRow } from './native-row.js';
import { executeExtended, runAudited, snapshotAutomationTrigger } from './workspace-tools.js';
import { pollAutomationWatch } from './automation-watches.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const db = '12345678-1234-4234-8234-123456789aaa';
const view = '12345678-1234-4234-8234-123456789aac';
const user = '12345678-1234-4234-8234-123456789aad';
const ids = ['12345678-1234-4234-8234-123456789bbb', '12345678-1234-4234-8234-123456789bbc'];

function fixture() {
  const docs = new Map(), state = { operations: {} };
  const database = new Y.Doc(), map = new Y.Map(), fields = new Y.Map(), field = new Y.Map();
  database.getMap('data').set('database', map); map.set('id', db); map.set('fields', fields); map.set('views', new Y.Map());
  fields.set('amount', field); field.set('id', 'amount'); field.set('name', 'مبلغ'); field.set('ty', 1);
  docs.set(db, database);
  for (const [index, id] of ids.entries()) {
    const doc = new Y.Doc(), row = new Y.Map(), cells = new Y.Map(), cell = new Y.Map();
    doc.getMap('data').set('data', row); row.set('id', id); row.set('database_id', db); row.set('cells', cells);
    cells.set('amount', cell); cell.set('field_type', 1); cell.set('data', String(index + 1));
    docs.set(id, doc);
  }
  const store = {
    async update(fn) { return fn(state); },
    async read(fn) { return fn(structuredClone(state)); },
  };
  let failRow;
  const created = [];
  const cloud = async (path, token, options = {}) => {
    const url = new URL(path, 'http://cloud'), p = url.pathname;
    if (p === '/api/workspace') return [{ workspace_id: ws, role: 'Owner' }];
    if (p === '/api/user/profile') return { uuid: user, uid_string: '42' };
    if (p.endsWith('/folder')) return { view_id: view, access_level: 50, is_locked: false };
    if (p.endsWith('/permission')) {
      const id = p.split('/').at(-2);
      return { object_id: id, collab_type: id === db ? 1 : 4, governing_view_id: view, can_read: true, can_write: true };
    }
    if (p.endsWith('/fields')) return [{ id: 'amount', field_type: 'Number' }];
    if (p.endsWith('/row') && options.method === 'POST') { created.push(options.body.cells); return '12345678-1234-4234-8234-123456789eee'; }
    if (p.endsWith('/row')) return ids.map((id) => ({ id }));
    if (p.endsWith('/row/detail')) return url.searchParams.get('ids').split(',').map((id) => ({ id, cells: {} }));
    const id = p.split('/').at(p.endsWith('/web-update') ? -2 : -1), doc = docs.get(id);
    if (p.endsWith('/web-update') && doc) {
      if (id === failRow) throw new Error('network failure');
      Y.applyUpdate(doc, Uint8Array.from(options.body.doc_state)); return null;
    }
    if (p.includes('/collab/') && doc) return { object_id: id, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(doc)) };
    throw new Error('Unexpected cloud path: ' + path);
  };
  const context = { cloud, token: 'test', workspaceId: ws, userId: user, scope: 'read write delete', store };
  const value = (id) => docs.get(id).getMap('data').get('data').get('cells').get('amount').get('data');
  const revision = async (id) => {
    const row = await readNativeRow({ ...context, databaseId: db, rowId: id });
    try { return row.revision; } finally { row.doc.destroy(); }
  };
  const run = (name, args) => runAudited(name, args, context, () => executeExtended(name, args, context));
  return { context, value, revision, run, docs, created, fail: (id) => { failRow = id; }, close: () => { for (const doc of docs.values()) doc.destroy(); } };
}

test('restores a recorded bulk update and refuses stale rows before any restoration', async () => {
  const f = fixture();
  try {
    const rows = await Promise.all(ids.map(async (id) => ({ row_id: id, cells: { amount: 10 }, expected_revision: await f.revision(id) })));
    const result = await f.run('bulk_update_database_rows', { database_id: db, rows, idempotency_key: 'bulk-rollback-1' });
    assert.equal(f.value(ids[0]), '10');
    assert.equal(result.data.inverse.operation, 'restore_bulk_rows');
    const rollback = await f.run('rollback_changes', { operation_id: result.operationId, confirm: true, idempotency_key: 'rollback-bulk-1' });
    assert.equal(rollback.data.restored, true);
    assert.deepEqual(ids.map(f.value), ['1', '2']);
  } finally { f.close(); }
  const g = fixture();
  try {
    const rows = await Promise.all(ids.map(async (id) => ({ row_id: id, cells: { amount: 10 }, expected_revision: await g.revision(id) })));
    const result = await g.run('bulk_update_database_rows', { database_id: db, rows, idempotency_key: 'bulk-rollback-2' });
    g.docs.get(ids[1]).getMap('data').get('data').get('cells').get('amount').set('data', '99');
    await assert.rejects(g.run('rollback_changes', { operation_id: result.operationId, confirm: true, idempotency_key: 'rollback-bulk-2' }),
      (error) => error.code === 'VERSION_CONFLICT');
    assert.deepEqual(ids.map(g.value), ['10', '99']);
  } finally { g.close(); }
});

test('compensates confirmed bulk writes after an uncertain later write', async () => {
  const f = fixture();
  try {
    const rows = await Promise.all(ids.map(async (id) => ({ row_id: id, cells: { amount: 10 }, expected_revision: await f.revision(id) })));
    f.fail(ids[1]);
    await assert.rejects(f.run('bulk_update_database_rows', { database_id: db, rows, idempotency_key: 'bulk-failure-1' }),
      (error) => error.code === 'PARTIAL_FAILURE' && error.details.confirmed_restored.includes(ids[0]));
    assert.deepEqual(ids.map(f.value), ['1', '2']);
  } finally { f.close(); }
});

test('exports paginated cells and validates imports against the destination schema', async () => {
  const f = fixture();
  try {
    const first = await executeExtended('export_database', { database_id: db, limit: 1 }, f.context);
    assert.equal(first.has_more, true);
    assert.deepEqual(first.rows[0], { source_row_id: ids[0], cells: { amount: 1 }, omitted_field_ids: [] });
    const second = await executeExtended('export_database', { database_id: db, limit: 1, cursor: first.next_cursor }, f.context);
    assert.equal(second.rows[0].cells.amount, 2);
    assert.equal(second.has_more, false);
    const rows = first.rows;
    const preview = await executeExtended('preview_import_database', { database_id: db, rows }, f.context);
    assert.equal(preview.row_count, 1);
    await assert.rejects(f.run('import_database', { database_id: db, rows, expected_schema_revision: 'a'.repeat(64),
      idempotency_key: 'import-invalid-1' }), (error) => error.code === 'VERSION_CONFLICT');
    await assert.rejects(executeExtended('preview_import_database', {
      database_id: db, rows: [{ cells: {}, omitted_field_ids: ['amount'] }],
    }, f.context), (error) => error.code === 'VALIDATION_ERROR');
    const result = await f.run('import_database', { database_id: db, rows, expected_schema_revision: preview.schema_revision,
      idempotency_key: 'import-valid-1' });
    assert.equal(result.data.row_ids.length, 1);
    assert.deepEqual(f.created, [{ amount: 1 }]);
  } finally { f.close(); }
});

test('runs scoped manual automations with revisions, history and idempotency', async () => {
  const f = fixture();
  try {
    const created = await f.run('create_automation', { database_id: db, name: 'افزایش مبلغ', trigger: 'manual',
      conditions: [{ field_id: 'amount', operator: 'gt', value: 1 }], cells: { amount: 10 }, idempotency_key: 'automation-create-1' });
    const draft = created.data;
    assert.equal(draft.enabled, false);
    const tested = await executeExtended('test_automation', { automation_id: draft.automation_id, row_id: ids[1] }, f.context);
    assert.equal(tested.matched, true);
    await assert.rejects(executeExtended('test_automation', { automation_id: draft.automation_id, row_id: ids[1] },
      { ...f.context, userId: 'other' }), (error) => error.code === 'RESOURCE_NOT_FOUND');
    const enabled = (await f.run('enable_automation', { automation_id: draft.automation_id, expected_revision: draft.revision,
      idempotency_key: 'automation-enable-1' })).data;
    const args = { automation_id: enabled.automation_id, row_id: ids[1], expected_revision: enabled.revision,
      expected_row_revision: tested.row_revision, confirm: true, idempotency_key: 'automation-run-1' };
    const run = await f.run('run_automation', args);
    assert.equal(run.data.status, 'completed');
    assert.equal(f.value(ids[1]), '10');
    const replay = await f.run('run_automation', args);
    assert.equal(replay.replayed, true);
    const history = await executeExtended('get_automation_runs', { automation_id: enabled.automation_id }, f.context);
    assert.equal(history.length, 1);
    assert.equal(history[0].status, 'completed');
    const updated = (await f.run('update_automation', { automation_id: enabled.automation_id, expected_revision: enabled.revision,
      name: 'نام تازه', idempotency_key: 'automation-update-1' })).data;
    assert.equal(updated.enabled, false);
    await assert.rejects(f.run('run_automation', { ...args, idempotency_key: 'automation-run-2' }),
      (error) => error.code === 'VERSION_CONFLICT');
    const deleted = await f.run('delete_automation', { automation_id: updated.automation_id, expected_revision: updated.revision,
      confirm: true, idempotency_key: 'automation-delete-1' });
    assert.equal(deleted.data.deleted, true);
    assert.deepEqual(await executeExtended('list_automations', {}, f.context), []);
  } finally { f.close(); }
});

test('creates and executes scoped MCP buttons through the validated action engine', async () => {
  const f = fixture();
  try {
    const button = (await f.run('create_button', { database_id: db, name: 'ثبت مبلغ', cells: { amount: 25 },
      idempotency_key: 'button-create-1' })).data;
    assert.ok(button.button_id); assert.equal(button.automation_id, undefined);
    assert.deepEqual(await executeExtended('list_automations', {}, f.context), []);
    await assert.rejects(executeExtended('get_automation', { automation_id: button.button_id }, f.context),
      (error) => error.code === 'RESOURCE_NOT_FOUND');
    await assert.rejects(executeExtended('get_button', { button_id: button.button_id }, { ...f.context, userId: 'other' }),
      (error) => error.code === 'RESOURCE_NOT_FOUND');
    const preview = await executeExtended('test_button', { button_id: button.button_id, row_id: ids[0] }, f.context);
    const args = { button_id: button.button_id, row_id: ids[0], expected_revision: preview.button_revision,
      expected_row_revision: preview.row_revision, confirm: true, idempotency_key: 'button-run-1' };
    await assert.rejects(f.run('execute_button', { ...args, confirm: false, idempotency_key: 'button-no-confirm' }),
      (error) => error.code === 'VALIDATION_ERROR');
    assert.equal((await f.run('execute_button', args)).data.status, 'completed');
    assert.equal(f.value(ids[0]), '25');
    assert.equal((await f.run('execute_button', args)).replayed, true);
    const runs = await executeExtended('get_button_runs', { button_id: button.button_id }, f.context);
    assert.equal(runs.length, 1); assert.equal(runs[0].button_id, button.button_id);
    const updated = (await f.run('update_button', { button_id: button.button_id, expected_revision: button.revision,
      cells: { amount: 30 }, idempotency_key: 'button-update-1' })).data;
    assert.equal(updated.enabled, true);
    await assert.rejects(f.run('update_button', { button_id: button.button_id, expected_revision: button.revision,
      name: 'قدیمی', idempotency_key: 'button-stale-1' }), (error) => error.code === 'VERSION_CONFLICT');
    const deleted = (await f.run('delete_button', { button_id: button.button_id, expected_revision: updated.revision,
      confirm: true, idempotency_key: 'button-delete-1' })).data;
    assert.equal(deleted.deleted, true);
    assert.deepEqual(await executeExtended('list_buttons', {}, f.context), []);
  } finally { f.close(); }
});

test('observes field changes only after consent and executes through the audited row path', async () => {
  const f = fixture();
  try {
    const fields = f.docs.get(db).getMap('data').get('database').get('fields');
    const label = new Y.Map(); fields.set('label', label);
    label.set('id', 'label'); label.set('name', 'شرح'); label.set('ty', 0);
    const cloud = f.context.cloud;
    f.context.cloud = async (path, token, options) => path.endsWith('/fields')
      ? [{ id: 'amount', field_type: 'Number' }, { id: 'label', field_type: 'RichText' }] : cloud(path, token, options);
    f.context.scope = 'read write delete offline_access'; f.context.sessionId = 'family';
    const draft = (await f.run('create_automation', { database_id: db, name: 'تغییر مبلغ', trigger: 'field_changed',
      trigger_field_id: 'amount', conditions: [{ field_id: 'amount', operator: 'gt', value: 1 }],
      cells: { label: 'بررسی شد' }, idempotency_key: 'watch-create-1' })).data;
    await assert.rejects(f.run('enable_automation', { automation_id: draft.automation_id, expected_revision: draft.revision,
      idempotency_key: 'watch-no-consent' }), e => e.code === 'PERMISSION_DENIED');
    const enabled = (await f.run('enable_automation', { automation_id: draft.automation_id, expected_revision: draft.revision,
      confirm: true, idempotency_key: 'watch-enable-1' })).data;
    assert.equal(enabled.session_family_id, undefined);
    let calls = 0;
    const poll = () => pollAutomationWatch({ store: f.context.store, authorize: async () => f.context,
      snapshot: snapshotAutomationTrigger, execute: async (ctx, rule, event) => {
        calls++;
        const context = { ...ctx, eventAutomationId: rule.automation_id };
        const args = { automation_id: rule.automation_id, row_id: event.row_id, expected_revision: rule.revision,
          expected_row_revision: event.row_revision, confirm: true, idempotency_key: event.key };
        return (await runAudited('run_automation', args, context, () => executeExtended('run_automation', args, context))).data;
      } });
    assert.equal((await poll()).changes, 0);
    f.docs.get(ids[1]).getMap('data').get('data').get('cells').get('amount').set('data', '3');
    assert.equal((await poll()).changes, 1); assert.equal(calls, 1);
    assert.equal(f.docs.get(ids[1]).getMap('data').get('data').get('cells').get('label').get('data'), 'بررسی شد');
    assert.equal((await poll()).changes, 0);
    await assert.rejects(executeExtended('run_automation', { automation_id: enabled.automation_id, row_id: ids[1],
      expected_revision: enabled.revision, expected_row_revision: await f.revision(ids[1]), confirm: true,
      idempotency_key: 'watch-direct-1' }, f.context), e => e.code === 'PERMISSION_DENIED');
    const runs = await executeExtended('get_automation_runs', { automation_id: enabled.automation_id }, f.context);
    assert.ok(runs.some(r => r.kind === 'trigger' && r.status === 'completed'));
  } finally { f.close(); }
});

test('enables independent watches and rejects a cycle across enabled rules', async () => {
  const f = fixture();
  try {
    const fields = f.docs.get(db).getMap('data').get('database').get('fields');
    for (const id of ['label', 'note']) {
      const field = new Y.Map(); fields.set(id, field);
      field.set('id', id); field.set('name', id); field.set('ty', 0);
    }
    const cloud = f.context.cloud;
    f.context.cloud = async (path, token, options) => path.endsWith('/fields')
      ? [{ id: 'amount', field_type: 'Number' }, { id: 'label', field_type: 'RichText' },
        { id: 'note', field_type: 'RichText' }] : cloud(path, token, options);
    f.context.scope = 'read write delete offline_access'; f.context.sessionId = 'family';
    const create = async (trigger, cells, key) => (await f.run('create_automation', {
      database_id: db, name: key, trigger: 'field_changed', trigger_field_id: trigger,
      conditions: [], cells, idempotency_key: 'create-' + key,
    })).data;
    const enable = (rule, key) => f.run('enable_automation', { automation_id: rule.automation_id,
      expected_revision: rule.revision, confirm: true, idempotency_key: 'enable-' + key });
    const first = await create('amount', { label: 'اول' }, 'first');
    const second = await create('note', { label: 'دوم' }, 'second');
    const cycle = await create('label', { amount: 10 }, 'cycle');
    assert.equal((await enable(first, 'first')).data.enabled, true);
    assert.equal((await enable(second, 'second')).data.enabled, true);
    await assert.rejects(enable(cycle, 'cycle'), e => e.code === 'VALIDATION_ERROR');
    const rules = await executeExtended('list_automations', { database_id: db }, f.context);
    assert.equal(rules.filter(rule => rule.enabled).length, 2);
  } finally { f.close(); }
});

test('writes native row comments and sends validated mentions for an automation', async () => {
  const f = fixture(), recipient = '12345678-1234-4234-8234-123456789abc';
  try {
    const views = f.docs.get(db).getMap('data').get('database').get('views'), v = new Y.Map();
    views.set(view, v); v.set('id', view); v.set('database_id', db);
    const cloud = f.context.cloud, notifications = [];
    f.context.cloud = async (path, token, options) => {
      if (path.endsWith('/page-view/' + view)) return { view_id: view };
      if (path.endsWith('/mentionable-person')) return { persons: [{ person_id: recipient, invited: false }] };
      if (path.endsWith('/comment/notification')) { notifications.push(options.body); return null; }
      return cloud(path, token, options);
    };
    const target = { database_id: db, view_id: view, row_id: ids[0] };
    const created = (await f.run('create_row_comment', { ...target, content: 'سلام @[همکار](' + recipient + ')',
      expected_revision: await f.revision(ids[0]), idempotency_key: 'row-comment-1' })).data;
    assert.equal(created.notification_status, 'sent');
    assert.deepEqual(notifications[0].mentioned_user_uuids, [recipient]);
    const listed = await executeExtended('list_row_comments', target, f.context);
    assert.equal(listed.comments[0].id, created.comment_id);
    const resolved = (await f.run('resolve_row_comment', { ...target, comment_id: created.comment_id, resolved: true,
      expected_revision: listed.revision, idempotency_key: 'row-resolve-1' })).data;
    assert.equal((await executeExtended('list_row_comments', target, f.context)).comments[0].resolved, true);
    await f.run('delete_row_comment', { ...target, comment_id: created.comment_id, confirm: true,
      expected_revision: resolved.revision, idempotency_key: 'row-delete-1' });
    const draft = (await f.run('create_automation', { database_id: db, name: 'اطلاع مسئول', trigger: 'manual',
      conditions: [], cells: { amount: 12 }, notification: { view_id: view, recipient_id: recipient, message: 'تسک تکمیل شد' },
      idempotency_key: 'notify-create-1' })).data;
    const enabled = (await f.run('enable_automation', { automation_id: draft.automation_id, expected_revision: draft.revision,
      idempotency_key: 'notify-enable-1' })).data;
    const result = await f.run('run_automation', { automation_id: enabled.automation_id, row_id: ids[0],
      expected_revision: enabled.revision, expected_row_revision: await f.revision(ids[0]), confirm: true,
      idempotency_key: 'notify-run-1' });
    assert.equal(result.data.notification_status, 'sent'); assert.equal(notifications.length, 2);
    assert.equal(f.value(ids[0]), '12');
  } finally { f.close(); }
});
