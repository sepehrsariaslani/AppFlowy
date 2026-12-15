import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { documentSearchText, rankLocalSemantic } from './local-semantic.js';
import { executeExtended } from './workspace-tools.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const ids = ['12345678-1234-4234-8234-123456789aaa', '12345678-1234-4234-8234-123456789bbb',
  '12345678-1234-4234-8234-123456789ccc', '12345678-1234-4234-8234-123456789ddd'];

function docBytes(page, text) {
  const doc = new Y.Doc(), root = new Y.Map(), blocks = new Y.Map(), meta = new Y.Map();
  doc.getMap('data').set('document', root); root.set('page_id', 'root'); root.set('blocks', blocks); root.set('meta', meta);
  const children = new Y.Map(), texts = new Y.Map(); meta.set('children_map', children); meta.set('text_map', texts);
  for (const [id, ty, parent] of [['root', 'page', ''], ['p', 'paragraph', 'root']]) {
    const b = new Y.Map(); b.set('id', id); b.set('ty', ty); b.set('parent', parent); b.set('children', id);
    blocks.set(id, b); children.set(id, new Y.Array());
  }
  children.get('root').push(['p']); blocks.get('p').set('external_id', 'p');
  const t = new Y.Text(); texts.set('p', t); t.insert(0, text);
  const bytes = Y.encodeStateAsUpdate(doc); doc.destroy();
  return { object_id: page, version: 0, doc_state: Array.from(bytes) };
}

test('local ranking finds co-occurring terms and normalizes Persian letters', () => {
  const docs = ['فروش درآمد مشتری', 'فروش مشتری سفارش', 'آشپزی غذا دستور', 'درآمد سود فروش'].map((text, i) => ({ page_id: ids[i], text }));
  const result = rankLocalSemantic('درآمد', docs);
  assert.ok(result.some(r => r.page_id === ids[1] && r.lexical_score === 0 && r.score > 0));
  assert.ok(!result.some(r => r.page_id === ids[2]));
  assert.deepEqual(rankLocalSemantic('كتاب', [{ page_id: ids[0], text: 'کتاب' }])[0].page_id, ids[0]);
  assert.deepEqual(rankLocalSemantic('ناشناخته', docs), []);
});

test('semantic search reads only authorized workspace documents', async () => {
  const texts = ['فروش درآمد مشتری', 'فروش مشتری سفارش', 'آشپزی غذا دستور', 'درآمد سود فروش'];
  const requests = [];
  const cloud = async (path) => {
    requests.push(path);
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role: 'Owner' }];
    if (path.includes('/folder?')) return { view_id: ws, children: ids.map((id, i) => ({ view_id: id, layout: 0, name: 'سند ' + i })) };
    if (path.includes('/permission?')) {
      const id = ids.find(id => path.includes(id));
      return { object_id: id, collab_type: 0, can_read: id !== ids[3] };
    }
    const index = ids.findIndex(id => path.includes('/collab/' + id + '?'));
    if (index >= 0 && index < 3) return docBytes(ids[index], texts[index]);
    throw Error('Unexpected request ' + path);
  };
  const ctx = { cloud, token: 'test', workspaceId: ws };
  const result = await executeExtended('semantic_search', { query: 'درآمد' }, ctx);
  assert.equal(result.method, 'local_lsa'); assert.equal(result.scanned, 3); assert.equal(result.skipped, 1);
  assert.ok(!result.results.some(r => r.page_id === ids[3]));
  assert.ok(!requests.some(p => p.includes('/collab/' + ids[3] + '?')));
  await assert.rejects(executeExtended('semantic_search', { query: 'درآمد', page_ids: [ws] }, ctx),
    e => e.code === 'RESOURCE_NOT_FOUND');
});

test('document extraction excludes orphaned text and reports truncation', () => {
  const doc = new Y.Doc(), root = new Y.Map(), blocks = new Y.Map(), children = new Y.Map(), texts = new Y.Map();
  doc.getMap('fixture').set('blocks', blocks); doc.getMap('fixture').set('texts', texts);
  const list = new Y.Array(); doc.getMap('lists').set('root', list); list.push(['p']);
  const block = new Y.Map(); block.set('parent', 'root'); block.set('external_id', 'p');
  blocks.set('p', block); texts.set('p', new Y.Text('abcdefgh')); texts.set('orphan', new Y.Text('hidden'));
  try {
    assert.deepEqual(documentSearchText({ rootId: 'root', rootChildren: list, blocks, children, texts }, 4),
      { text: 'abcd', truncated: true });
  } finally { doc.destroy(); }
});
