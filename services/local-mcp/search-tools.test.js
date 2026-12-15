import assert from 'node:assert/strict';
import test from 'node:test';
import { executeExtended } from './workspace-tools.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const doc = '12345678-1234-4234-8234-123456789aaa';
const denied = '12345678-1234-4234-8234-123456789bbb';
const other = '12345678-1234-4234-8234-123456789ccc';
const db = '12345678-1234-4234-8234-123456789ddd';

test('document search filters database, foreign and unauthorized results without losing pagination', async () => {
  const calls = [];
  const cloud = async (path) => {
    calls.push(path);
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role: 'Owner' }];
    if (path.startsWith('/api/search/')) return { has_more: true, next_offset: 10, items: [
      { workspace_id: ws, object_id: doc, title: 'سند', preview: 'متن', score: 0.9 },
      { workspace_id: ws, object_id: denied }, { workspace_id: other, object_id: other },
      { workspace_id: ws, object_id: db, database_id: db },
    ] };
    if (path.endsWith('/page-view/' + doc)) return { view_id: doc, layout: 0 };
    if (path.endsWith('/page-view/' + denied)) { const e = Error('denied'); e.status = 403; throw e; }
    if (path.includes('/collab/' + doc + '/permission')) return { object_id: doc, collab_type: 0, can_read: true };
    throw Error('Unexpected cloud path: ' + path);
  };
  const ctx = { cloud, token: 'test', workspaceId: ws };
  const result = await executeExtended('search_documents', { query: 'سند' }, ctx);
  assert.deepEqual(result.items.map((item) => item.page_id), [doc]);
  assert.equal(result.next_offset, 10);
  assert.ok(!calls.some((path) => path.includes(other) || path.includes(db)));
  await assert.rejects(executeExtended('search_documents', { query: '   ' }, ctx), (e) => e.code === 'VALIDATION_ERROR');
});

test('rejects broken search pagination', async () => {
  const cloud = async (path) => path.startsWith('/api/workspace?') ? [{ workspace_id: ws, role: 'Owner' }]
    : { items: [], has_more: true, next_offset: 0 };
  await assert.rejects(executeExtended('search_documents', { query: 'سند' }, { cloud, token: 'test', workspaceId: ws }),
    (e) => e.code === 'UPSTREAM_ERROR');
});
