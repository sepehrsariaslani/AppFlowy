import assert from 'node:assert/strict';
import test from 'node:test';
import { executeExtended } from './workspace-tools.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const parent = '12345678-1234-4234-8234-123456789aaa';
const a = '12345678-1234-4234-8234-123456789aab';
const b = '12345678-1234-4234-8234-123456789aac';
const c = '12345678-1234-4234-8234-123456789aad';
const child = '12345678-1234-4234-8234-123456789aae';
const database = '12345678-1234-4234-8234-123456789aaf';

function fixture() {
  const pages = new Map([parent, a, b, c, child].map((id) => [id, { view_id: id, name: id, parent_view_id: id === parent ? ws : id === child ? a : parent }]));
  const orders = new Map([[parent, [a, b, c]], [a, [child]], [b, []], [c, []], [child, []]]);
  let writes = 0, fail = false, locked = null;
  const cloud = async (path, token, options = {}) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role: 'Owner' }];
    if (path.includes('/permission?')) return { object_id: database, collab_type: 1, governing_view_id: a, can_read: true, can_write: true };
    if (path.includes('/folder?')) {
      const id = new URL(path, 'http://cloud').searchParams.get('root_view_id');
      return { ...pages.get(id), access_level: 50, is_locked: id === locked, children: (orders.get(id) ?? []).map((v) => pages.get(v)) };
    }
    const match = path.match(/\/page-view\/([^/]+)(\/move)?$/);
    if (match && !match[2]) return pages.get(match[1]);
    if (match?.[2] && options.method === 'POST') {
      writes++; if (fail) throw new Error('network');
      const page = pages.get(match[1]), { new_parent_view_id: next, prev_view_id: previous } = options.body;
      const old = orders.get(page.parent_view_id); old.splice(old.indexOf(page.view_id), 1);
      const order = orders.get(next) ?? []; order.splice(previous ? order.indexOf(previous) + 1 : 0, 0, page.view_id);
      orders.set(next, order); page.parent_view_id = next; return null;
    }
    throw new Error('Unexpected request ' + path);
  };
  return { context: { cloud, token: 'test', workspaceId: ws, userId: 'test' }, orders, writes: () => writes,
    lock: (id) => { locked = id; }, fail: () => { fail = true; } };
}

test('reorders direct children with a revision and refuses stale or locked changes', async () => {
  const f = fixture();
  const { revision } = await executeExtended('get_page_children', { parent_id: parent }, f.context);
  const args = { parent_id: parent, page_ids: [c, a, b], expected_revision: revision, idempotency_key: 'reorder-1' };
  await assert.rejects(executeExtended('reorder_pages', { ...args, expected_revision: '0'.repeat(64) }, f.context), (e) => e.code === 'VERSION_CONFLICT');
  f.lock(b);
  await assert.rejects(executeExtended('reorder_pages', args, f.context), (e) => e.code === 'PERMISSION_DENIED');
  assert.equal(f.writes(), 0); f.lock(null);
  await executeExtended('reorder_pages', args, f.context);
  assert.deepEqual(f.orders.get(parent), [c, a, b]); assert.equal(f.writes(), 1);
});

test('prevents cyclic moves and validates previous sibling before moving the main database view', async () => {
  const f = fixture();
  await assert.rejects(executeExtended('move_page', { page_id: a, parent_id: child, idempotency_key: 'move-cycle' }, f.context), (e) => e.code === 'VALIDATION_ERROR');
  await assert.rejects(executeExtended('move_page', { page_id: a, parent_id: parent, previous_id: child, idempotency_key: 'move-sibling' }, f.context), (e) => e.code === 'VALIDATION_ERROR');
  const result = await executeExtended('move_database', { database_id: database, parent_id: b, idempotency_key: 'move-db-1' }, f.context);
  assert.equal(result.view_id, a); assert.deepEqual(f.orders.get(b), [a]); assert.equal(f.writes(), 1);
});

test('reports uncertain reorder after an attempted move', async () => {
  const f = fixture(); f.fail();
  const { revision } = await executeExtended('get_page_children', { parent_id: parent }, f.context);
  await assert.rejects(executeExtended('reorder_pages', { parent_id: parent, page_ids: [c, b, a], expected_revision: revision, idempotency_key: 'reorder-fail' }, f.context), (e) => e.code === 'PARTIAL_FAILURE');
  assert.equal(f.writes(), 1);
});
