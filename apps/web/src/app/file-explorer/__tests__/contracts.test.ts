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
