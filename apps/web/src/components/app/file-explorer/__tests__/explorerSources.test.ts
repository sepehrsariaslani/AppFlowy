import { v5 as uuidv5 } from 'uuid';
import * as Y from 'yjs';

import { explorerSourcePath, listExplorerSources, sourceStoragePath, SourceUnavailable } from '../explorerSources';

const ws = '10000000-0000-4000-8000-000000000001';
const db = '20000000-0000-4000-8000-000000000002';
const view = '30000000-0000-4000-8000-000000000003';
const row = '40000000-0000-4000-8000-000000000004';
const page = '50000000-0000-4000-8000-000000000005';
const hidden = '60000000-0000-4000-8000-000000000006';
const base = '/api/workspace/' + ws;
const storage = '/api/file_storage/' + ws + '/v1/blob/' + page + '/photo-1';

function documentState(id: string) {
  const doc = new Y.Doc();
  const document = new Y.Map();
  const blocks = new Y.Map();
  const meta = new Y.Map();
  const children = new Y.Map();
  const texts = new Y.Map();
  const root = new Y.Map();
  const image = new Y.Map();
  const paragraph = new Y.Map();
  const list = new Y.Array();
  const text = new Y.Text();
  doc.getMap('data').set('document', document);
  document.set('page_id', 'root'); document.set('blocks', blocks); document.set('meta', meta);
  meta.set('children_map', children); meta.set('text_map', texts);
  blocks.set('root', root); root.set('id', 'root'); root.set('ty', 'page'); root.set('children', 'root-children');
  children.set('root-children', list); list.push(['img', 'paragraph']);
  blocks.set('img', image); image.set('id', 'img'); image.set('parent', 'root'); image.set('ty', 'image');
  image.set('data', JSON.stringify({ url: storage.replace(page, id), name: 'photo', source: 'upload' }));
  blocks.set('paragraph', paragraph); paragraph.set('id', 'paragraph'); paragraph.set('parent', 'root');
  paragraph.set('ty', 'paragraph'); paragraph.set('external_id', 'text');
  texts.set('text', text); text.insert(0, 'Product description');
  const bytes = Array.from(Y.encodeStateAsUpdateV2(doc));
  doc.destroy();
  return { object_id: id, version: 1, doc_state: bytes };
}

function fixture(denied = new Set([hidden])) {
  const calls: string[] = [];
  const read = async (path: string): Promise<unknown> => {
    calls.push(path);
    const collab = path.match(/^\/api\/workspace\/v1\/[^/]+\/collab\/([^?]+)\?collab_type=(\d)$/);
    if (collab) {
      if (denied.has(collab[1])) throw new SourceUnavailable();
      if (collab[2] !== '0') return { object_id: collab[1], version: 0, doc_state: [1] };
      return documentState(collab[1]);
    }
    if (path === base + '/database?offset=0&limit=16' || path === base + '/database?offset=0&limit=200') {
      return [{ id: db, views: [{ view_id: view, name: 'Products' }] }];
    }
    if (path === base + '/database/' + db + '/row') return [{ id: row }, { id: hidden }];
    if (path === base + '/database/' + db + '/fields') return [
      { id: 'title', name: 'Name', field_type: 'RichText', is_primary: true },
      { id: 'desc', name: 'Description', field_type: 'RichText', is_primary: false },
      { id: 'media', name: 'Photos', field_type: 'Media', is_primary: false },
    ];
    if (path.startsWith(base + '/database/' + db + '/row/detail?ids=' + row)) return [{
      id: row, has_doc: true, cells: { Name: 'Product', Description: 'Details', Photos: { files: [
        { id: 'photo', name: 'product.jpg', url: storage.replace(page, view), upload_type: 2 },
        { id: 'web', name: 'External', url: 'https://example.com/image.jpg', upload_type: 1 },
        { id: 'bad', name: 'Unsafe', url: 'javascript:alert(1)', upload_type: 1 },
        { id: 'private', name: 'Private', url: storage.replace(page, hidden), upload_type: 2 },
      ] } },
    }];
    if (path === base + '/folder?depth=10') return { view_id: ws, children: [
      { view_id: page, name: 'Page', layout: 0, children: [] },
      { view_id: hidden, name: 'Private', layout: 0, children: [] },
    ] };
    throw new Error('Unexpected request: ' + path);
  };
  return { read, calls, denied };
}

it('lists legacy databases and accessible rows with descriptions and image covers', async () => {
  const { read, calls } = fixture();
  const databases = await listExplorerSources(read, ws, { kind: 'databases' }, 0);
  expect(databases.entries[0]).toMatchObject({ name: 'Products', location: { kind: 'rows', databaseId: db, viewId: view } });
  const rows = await listExplorerSources(read, ws, { kind: 'rows', databaseId: db, viewId: view }, 0);
  expect(rows.entries).toHaveLength(1);
  expect(rows.entries[0]).toMatchObject({ name: 'Product', description: 'Details', cover: { id: 'f:media:photo' }, href: '/app/' + ws + '/' + view + '?r=' + row });
  expect(calls.some((path) => path.includes('/row/detail?') && path.includes(hidden))).toBe(false);
});

it('reads page attachments from reachable blocks and checks permissions again for content', async () => {
  const { read, calls, denied } = fixture();
  const pages = await listExplorerSources(read, ws, { kind: 'pages' }, 0);
  expect(pages.entries).toHaveLength(1);
  expect(pages.entries[0]).toMatchObject({ name: 'Page', description: 'Product description', cover: { id: 'b:img' } });
  expect(pages.entries[0].cover?.mime).toBe('image/*');
  const source = { kind: 'page' as const, pageId: page };
  expect(await explorerSourcePath(read, ws, source, 'b:img')).toBe(storage);
  denied.add(page);
  await expect(explorerSourcePath(read, ws, source, 'b:img')).rejects.toThrow('File unavailable');
  expect(calls.filter((p) => p.includes('/collab/' + hidden + '?collab_type=0'))).toHaveLength(1);
});

it('rechecks row membership and permission, includes row document files and never fetches external URLs', async () => {
  const { read, denied } = fixture();
  const source = { kind: 'row' as const, databaseId: db, viewId: view, rowId: row };
  const result = await listExplorerSources(read, ws, source, 0);
  expect(result.entries.map((entry) => entry.id)).toEqual(['f:media:photo', 'f:media:web', 'b:img']);
  expect(result.entries[1].file?.externalUrl).toBe('https://example.com/image.jpg');
  await expect(explorerSourcePath(read, ws, source, 'f:media:web')).rejects.toThrow();
  await expect(explorerSourcePath(read, ws, source, 'f:media:private')).rejects.toThrow();
  await expect(explorerSourcePath(read, ws, { ...source, viewId: hidden }, 'f:media:photo')).rejects.toThrow('Database view not found');
  await expect(explorerSourcePath(read, ws, { ...source, rowId: page }, 'b:img')).rejects.toThrow('Row not found');
  denied.add(row);
  await expect(explorerSourcePath(read, ws, source, 'f:media:photo')).rejects.toThrow('Access denied');
});

it('reconstructs storage URLs within the current workspace and rejects unsafe paths', () => {
  expect(sourceStoragePath(ws, page, 'file.jpg')).toBe('/api/file_storage/' + ws + '/v1/blob/' + page + '/file.jpg');
  expect(sourceStoragePath(ws, page, 'https://old.example' + storage)).toBe(storage);
  expect(sourceStoragePath(ws, page, storage.replace(ws, db))).toBeUndefined();
  expect(sourceStoragePath(ws, page, storage + '?token=x')).toBeUndefined();
  expect(sourceStoragePath(ws, page, '../private')).toBeUndefined();
  expect(uuidv5('document_id', row)).toMatch(/^[a-f0-9-]{36}$/);
});

it('reads the actual primary cell from the authorized row when the detail endpoint omits it', async () => {
  const { read } = fixture();
  const doc = new Y.Doc();
  const rowMap = new Y.Map();
  const cells = new Y.Map();
  const cell = new Y.Map();
  doc.getMap('data').set('data', rowMap);
  rowMap.set('cells', cells);
  cells.set('title', cell);
  cell.set('data', 'نام محصول');
  const state = { object_id: row, version: 1, doc_state: Array.from(Y.encodeStateAsUpdateV2(doc)) };
  doc.destroy();
  const customRead = async (path: string) => {
    if (path.includes('/collab/' + row + '?collab_type=4')) return state;
    const result = await read(path);
    if (path.includes('/row/detail?')) return (result as Array<{ cells: Record<string, unknown> }>).map((item) => ({ ...item, cells: { ...item.cells, Name: null } }));
    return result;
  };
  const result = await listExplorerSources(customRead, ws, { kind: 'rows', databaseId: db, viewId: view }, 0);
  expect(result.entries[0].name).toBe('نام محصول');
});
