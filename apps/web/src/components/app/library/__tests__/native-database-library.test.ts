import { loadNativeLibraryCatalogDetails, openNativeLibrary, syncNativeLibrary, updateNativeLibraryProperty } from '../native-database-library';

const mockApi = jest.fn();
let mockUser = 'user';
jest.mock('@/application/session/token', () => ({ getTokenParsed: () => ({ user: { id: mockUser } }) }));
jest.mock('@/components/app/agents/api', () => ({ agentApi: (...args: unknown[]) => mockApi(...args) }));

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = 'user';
});

it('continues indexing without repeating creation', async () => {
  mockApi.mockResolvedValueOnce({ viewId: 'view', more: true }).mockResolvedValueOnce({ viewId: 'view', more: false });
  await expect(openNativeLibrary('workspace', true, 'fa')).resolves.toBe('view');
  expect(mockApi.mock.calls.map(call => call[3].create)).toEqual([true, false]);
});

it('stops after the account changes or the request is aborted', async () => {
  mockApi.mockImplementationOnce(async () => { mockUser = 'other'; return { viewId: 'old', more: true }; });
  await expect(openNativeLibrary('workspace', true, 'fa')).rejects.toThrow('Session changed');
  const controller = new AbortController();
  controller.abort();
  await expect(openNativeLibrary('workspace', false, 'fa', controller.signal)).rejects.toThrow();
  expect(mockApi).toHaveBeenCalledTimes(1);
});

it('coalesces overlapping refreshes and checks again after a new creation', async () => {
  let finish!: (value: { viewId: string; more: boolean }) => void;
  mockApi.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce({ viewId: 'view', more: false });
  const first = syncNativeLibrary('workspace');
  const second = syncNativeLibrary('workspace');
  expect(second).toBe(first);
  finish({ viewId: 'view', more: false });
  await expect(first).resolves.toBe('view');
  expect(mockApi).toHaveBeenCalledTimes(2);
  expect(mockApi.mock.calls.every(call => call[3].create === false)).toBe(true);
});

it('loads native Library row properties for every catalog database and returns the new revision after edits', async () => {
  mockApi.mockImplementation(async (_workspace, route: string, _method, body) => {
    if (route === 'database-library/native/details') {
      return { properties: [{ id: 'priority', name: 'اولویت', fieldType: 'number', value: body.databaseId === 'db-2' ? 2 : 1, editable: true }],
        canEdit: true, rowRevision: body.databaseId === 'db-2' ? 'b'.repeat(64) : 'a'.repeat(64) };
    }
    return { rowRevision: 'c'.repeat(64) };
  });
  const loaded = new Map<string, { rowRevision?: string }>();
  const controller = new AbortController();

  await expect(loadNativeLibraryCatalogDetails('workspace', ['db-1', 'db-2'], controller.signal,
    (databaseId, details) => loaded.set(databaseId, details))).resolves.toBe(false);
  expect(loaded.get('db-1')?.rowRevision).toBe('a'.repeat(64));
  expect(loaded.get('db-2')?.rowRevision).toBe('b'.repeat(64));

  await expect(updateNativeLibraryProperty('workspace', 'db-1', 'priority', 3, 'a'.repeat(64)))
    .resolves.toEqual({ rowRevision: 'c'.repeat(64) });
});
