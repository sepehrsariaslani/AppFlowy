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

test('backlink scanning paginates visible documents and skips denied sources', async () => {
  const cloud = async (path) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role: 'Owner' }];
    if (path.includes('/folder?')) return { view_id: db, children: [
      { view_id: doc, layout: 0, name: 'سند' }, { view_id: denied, layout: 0, name: 'محدود' },
    ] };
    if (path.endsWith('/page-view/' + other)) return { view_id: other };
    if (path.includes('/collab/' + denied + '/permission')) return { object_id: denied, collab_type: 0, can_read: false };
    if (path.includes('/collab/' + doc + '/permission')) return { object_id: doc, collab_type: 0, can_read: true };
    if (path.includes('/collab/' + doc + '?')) {
      const Y = await import('yjs'), d = new Y.Doc(), root = new Y.Map(), blocks = new Y.Map(), meta = new Y.Map();
      d.getMap('data').set('document', root); root.set('page_id', 'root'); root.set('blocks', blocks); root.set('meta', meta);
      const children = new Y.Map(), texts = new Y.Map(); meta.set('children_map', children); meta.set('text_map', texts);
      for (const [id, ty, parent] of [['root', 'page', ''], ['p', 'paragraph', 'root']]) {
        const b = new Y.Map(); b.set('id', id); b.set('ty', ty); b.set('parent', parent); b.set('children', id);
        blocks.set(id, b); children.set(id, new Y.Array());
      }
      children.get('root').push(['p']); blocks.get('p').set('external_id', 'p');
      const text = new Y.Text(); texts.set('p', text); text.insert(0, '$', { mention: { type: 'page', page_id: other } });
      const result = { object_id: doc, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(d)) }; d.destroy(); return result;
    }
    throw Error('Unexpected cloud path: ' + path);
  };
  const ctx = { cloud, token: 'test', workspaceId: ws, userId: 'test' };
  const first = await executeExtended('get_backlinks', { page_id: other, scan_limit: 1 }, ctx);
  assert.equal(first.results[0].page_id, doc); assert.equal(first.has_more, true);
  const second = await executeExtended('get_backlinks', { page_id: other, scan_limit: 1, cursor: first.next_cursor }, ctx);
  assert.equal(second.skipped, 1); assert.equal(second.has_more, false); assert.deepEqual(second.results, []);
  await assert.rejects(executeExtended('get_backlinks', { page_id: other, cursor: first.next_cursor },
    { ...ctx, userId: 'another' }), (e) => e.code === 'VERSION_CONFLICT');
});
