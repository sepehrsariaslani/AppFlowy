import assert from 'node:assert/strict';
import test from 'node:test';
import { executeExtended } from './workspace-tools.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const source = '12345678-1234-4234-8234-123456789aaa';
const parent = '12345678-1234-4234-8234-123456789bbb';
const copy = '12345678-1234-4234-8234-123456789ccc';
const db = '12345678-1234-4234-8234-123456789ddd';
const newDb = '12345678-1234-4234-8234-123456789eee';
const code = (expected) => (error) => error.code === expected;
function fixture() {
  let task = true, writable = true, copied = false, writes = 0;
  const cloud = async (path, token, options = {}) => {
    const url = new URL(path, 'http://cloud');
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role: 'Owner' }];
    if (url.pathname.endsWith('/permission')) return { object_id: db, collab_type: 1, can_read: true,
      can_write: true, governing_view_id: source };
    if (url.pathname.endsWith('/database')) return [
      { id: db, views: [{ view_id: source }] }, ...(copied ? [{ id: newDb, views: [{ view_id: copy }] }] : []),
    ];
    if (url.pathname.endsWith('/folder')) return { view_id: url.searchParams.get('root_view_id'), access_level: writable ? 50 : 10 };
    if (url.pathname.includes('/page-view/') && !url.pathname.includes('/duplicate')) {
      const id = url.pathname.split('/').at(-1);
      return { view_id: id, parent_view_id: parent };
    }
    if (url.pathname.endsWith('/duplicate') && options.method === 'POST') {
      writes++; copied = true;
      assert.equal(options.duplicateTask, true);
      assert.equal(options.body.parent_view_id, parent);
      return { data: null, taskId: task ? 'task-1' : null };
    }
    if (url.pathname.endsWith('/duplicate/task-1')) return { result: { duplicated_view_id: copy } };
    throw Error('Unexpected cloud path: ' + path);
  };
  return { ctx: { cloud, token: 'test', workspaceId: ws }, writes: () => writes,
    task: (v) => { task = v; }, writable: (v) => { writable = v; } };
}

test('returns the verified new page and independent database IDs', async () => {
  const f = fixture();
  const p = await executeExtended('duplicate_page', { page_id: source, parent_id: parent, idempotency_key: 'copy-page-1' }, f.ctx);
  assert.equal(p.page_id, copy);
  const d = await executeExtended('duplicate_database', { database_id: db, parent_id: parent, idempotency_key: 'copy-db-1' }, f.ctx);
  assert.equal(d.database_id, newDb);
});

test('rejects unauthorized copies and reports uncertain asynchronous results', async () => {
  const f = fixture(), args = { page_id: source, parent_id: parent, idempotency_key: 'copy-page-2' };
  f.writable(false);
  await assert.rejects(executeExtended('duplicate_page', args, f.ctx), code('PERMISSION_DENIED'));
  assert.equal(f.writes(), 0);
  f.writable(true); f.task(false);
  await assert.rejects(executeExtended('duplicate_page', args, f.ctx), code('PARTIAL_FAILURE'));
  assert.equal(f.writes(), 1);
});
