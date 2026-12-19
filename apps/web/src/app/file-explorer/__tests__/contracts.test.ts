import { isExplorerRequest } from '../contracts';

const id = '12345678-1234-1234-1234-123456789abc';
const message = (operation: unknown) => ({ type: 'file-explorer-request', requestId: 'request', operation });

it('accepts only scoped operations and validates identifiers and updates', () => {
  expect(isExplorerRequest(message({ op: 'list' }))).toBe(true);
  expect(isExplorerRequest(message({ op: 'folder', name: 'Folder', parent_id: null }))).toBe(true);
  expect(isExplorerRequest(message({ op: 'update', id, changes: { parent_id: id, tags: ['tag'] } }))).toBe(true);
  expect(isExplorerRequest(message({ op: 'update', id, changes: { owner_uid: 1 } }))).toBe(false);
  expect(isExplorerRequest(message({ op: 'content', id: '../../secret' }))).toBe(false);
  expect(isExplorerRequest(message({ op: 'fetch', url: 'https://example.com' }))).toBe(false);
});

it('accepts only scoped source reads and bounded cursors', () => {
  expect(isExplorerRequest(message({ op: 'sources', location: { kind: 'databases' }, offset: 0 }))).toBe(true);
  expect(isExplorerRequest(message({ op: 'sources', location: { kind: 'rows', databaseId: id, viewId: id }, offset: 16 }))).toBe(true);
  expect(isExplorerRequest(message({ op: 'sources', location: { kind: 'pages' }, offset: -1 }))).toBe(false);
  expect(isExplorerRequest(message({ op: 'sources', location: { kind: 'page', pageId: '../private' }, offset: 0 }))).toBe(false);
  expect(isExplorerRequest(message({ op: 'source-content', source: { kind: 'page', pageId: id }, id: 'b:abc' }))).toBe(true);
  expect(isExplorerRequest(message({ op: 'source-content', source: { kind: 'databases' }, id: 'b:abc' }))).toBe(false);
  expect(isExplorerRequest(message({ op: 'source-content', source: { kind: 'page', pageId: id }, id: '../../secret' }))).toBe(false);
});
