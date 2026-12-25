import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ViewLayout } from '@/application/types';

import { LibraryPage } from '../LibraryPage';

const mockTranslate = (key: string) => key;
const mockCatalog = jest.fn();
const mockGetViews = jest.fn();
const mockOpen = jest.fn();
const mockLoad = jest.fn();
const mockNavigate = jest.fn();
const mockNative = jest.fn();
const mockLoadNativeDetails = jest.fn();
let mockWorkspace = 'workspace';
let mockUser: string | undefined;
let mockCatalogOnly = true;
let userSequence = 0;

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [new URLSearchParams(mockCatalogOnly ? 'catalog=1' : '')],
}));
jest.mock('../LibraryTableActions', () => ({
  LibraryTableActions: () => null,
}));
jest.mock('../native-database-library', () => ({
  libraryRoute: (workspace: string, view: string) => `/app/${workspace}/${view}?library=1&nativeLibrary=1`,
  getNativeLibraryDatabaseDetails: jest.fn(),
  loadNativeLibraryCatalogDetails: (...args: unknown[]) => mockLoadNativeDetails(...args),
  openNativeLibrary: (...args: unknown[]) => mockNative(...args),
  updateNativeLibraryProperty: jest.fn(),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: mockTranslate, i18n: { language: 'fa' } }),
}));
jest.mock('@/application/session/token', () => ({ getTokenParsed: () => mockUser ? { user: { id: mockUser } } : null }));
jest.mock('@/application/db', () => ({
  db: {
    transaction: jest.fn(async (_mode, _table, callback) => callback()),
    workspace_database_catalog: {
      where: () => ({ equals: () => ({ delete: async () => undefined }) }),
      bulkPut: async () => undefined,
    },
  },
}));
jest.mock('@/application/services/js-services/http/view-api', () => ({
  listWorkspaceDatabases: (...args: unknown[]) => mockCatalog(...args),
  getViews: (...args: unknown[]) => mockGetViews(...args),
  getView: jest.fn(),
}));
jest.mock('@/components/app/app.hooks', () => ({
  useCurrentWorkspaceId: () => mockWorkspace,
  useToView: () => mockOpen,
  useAppFavorites: () => ({ favoriteViews: [{ view_id: 'grid-2' }], loadFavoriteViews: mockLoad }),
  useAppRecent: () => ({ recentViews: [{ view_id: 'grid-1' }], loadRecentViews: mockLoad }),
}));
jest.mock('../DatabaseDetails', () => ({ DatabaseDetails: () => null }));
jest.mock('../LibraryCatalog', () => ({
  LibraryCatalog: ({ items, onOpen }: { items: { viewId: string; view: { name: string } }[]; onOpen: (id: string) => void }) =>
    items.map((item) => <button key={item.viewId} onClick={() => onOpen(item.viewId)}>{item.view.name}</button>),
}));

function makeView(id: string, name: string, isContainer = false, parent: string | null = null) {
  return { view_id: id, name, layout: ViewLayout.Grid, is_container: isContainer, embedded: false, icon: null, parent_view_id: parent };
}

const databases = [
  { database_id: '1', views: [makeView('page-1', 'اول', true), makeView('grid-1', 'Grid', false, 'page-1')] },
  { database_id: '2', views: [makeView('page-2', 'دوم', true), makeView('grid-2', 'Grid', false, 'page-2')] },
];

beforeEach(() => {
  jest.clearAllMocks();
  mockNative.mockResolvedValue(null);
  mockLoadNativeDetails.mockImplementation(async (_workspace, ids: string[], _signal, onDetails) => {
    ids.forEach((id) => onDetails(id, { canEdit: false, properties: [] }));
    return false;
  });
  mockCatalogOnly = true;
  mockWorkspace = 'workspace';
  mockUser = `user-${++userSequence}`;
  mockCatalog.mockResolvedValue(databases);
  mockGetViews.mockImplementation(async (_workspace, ids: string[]) => ids.map((id) => ({
    view_id: id, name: id === 'page-1' ? 'اول' : 'دوم', extra: { database_id: id === 'page-1' ? '1' : '2' }, children: [],
  })));
});

it('shows catalog names before metadata and filters favorite and recent views', async () => {
  let complete!: (value: unknown[]) => void;

  mockGetViews.mockReturnValue(new Promise((resolve) => { complete = resolve; }));
  render(<LibraryPage />);
  expect(await screen.findByRole('button', { name: 'اول' })).toBeTruthy();
  expect(mockCatalog).toHaveBeenCalledWith('workspace', expect.any(Function));
  expect(mockGetViews).toHaveBeenCalledWith('workspace', ['page-1', 'page-2'], 0);
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'databaseLibrary.favorites' }), { button: 0, ctrlKey: false });
  expect(await screen.findByRole('button', { name: 'دوم' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'اول' })).not.toBeTruthy();
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'databaseLibrary.recent' }), { button: 0, ctrlKey: false });
  fireEvent.click(await screen.findByRole('button', { name: 'اول' }));
  expect(mockOpen).toHaveBeenCalledWith('page-1');
  complete([]);
  expect((await screen.findByRole('alert')).textContent).toContain('databaseLibrary.partialError');
});

it('shows each authorized catalog page before the remaining pages arrive', async () => {
  let publish!: (page: typeof databases) => void;
  let finish!: (value: typeof databases) => void;

  mockCatalog.mockImplementation((_workspace, onPage) => {
    publish = onPage;
    return new Promise((resolve) => { finish = resolve; });
  });
  render(<LibraryPage />);
  await waitFor(() => expect(mockCatalog).toHaveBeenCalled());
  act(() => publish(databases.slice(0, 1)));
  expect(await screen.findByRole('button', { name: 'اول' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'دوم' })).not.toBeTruthy();
  expect(mockGetViews).not.toHaveBeenCalled();
  await act(async () => finish(databases));
  expect(await screen.findByRole('button', { name: 'دوم' })).toBeTruthy();
});

it('retries metadata on refresh and keeps names visible on partial failure', async () => {
  mockGetViews.mockResolvedValueOnce([{ view_id: 'page-2', extra: { database_id: '2' }, children: [] }]);
  render(<LibraryPage />);
  expect((await screen.findByRole('alert')).textContent).toContain('databaseLibrary.partialError');
  expect(screen.getByRole('button', { name: 'اول' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'databaseLibrary.refresh' }));
  await waitFor(() => expect(mockCatalog).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(mockGetViews).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeTruthy());
});

it('does not request data without a signed-in user', () => {
  mockUser = undefined;
  render(<LibraryPage />);
  expect(mockCatalog).not.toHaveBeenCalled();
  expect(screen.queryByRole('status')).not.toBeTruthy();
});


it('opens or provisions the native library directly without a setup button', async () => {
  mockCatalogOnly = false;
  mockNative.mockResolvedValueOnce('native-view');
  render(<LibraryPage />);

  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(
    '/app/workspace/native-view?library=1&nativeLibrary=1', { replace: true }
  ));
  expect(mockNative).toHaveBeenCalledWith('workspace', true, 'fa', expect.any(AbortSignal), false);
  expect(screen.queryByRole('button', { name: 'databaseLibrary.nativeTable' })).not.toBeTruthy();
  expect(mockCatalog).not.toHaveBeenCalled();
});

it('shows a retry and allows recovery if the native library cannot be opened', async () => {
  mockCatalogOnly = false;
  mockNative.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValueOnce('created-view');
  render(<LibraryPage />);
  expect((await screen.findByRole('alert')).textContent).toContain('databaseLibrary.nativeError');
  fireEvent.click(screen.getByRole('button', { name: 'databaseLibrary.reload' }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(
    '/app/workspace/created-view?library=1&nativeLibrary=1', { replace: true }
  ));
});

it('does not navigate after the account changes while opening the library', async () => {
  mockCatalogOnly = false;
  let resolve!: (value: string) => void;

  mockNative.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
  const page = render(<LibraryPage />);

  mockUser = 'another-user';
  await act(async () => resolve('old-view'));
  expect(mockNavigate).not.toHaveBeenCalled();
  page.unmount();
});
