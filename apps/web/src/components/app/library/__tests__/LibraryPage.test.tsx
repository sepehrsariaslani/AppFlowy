import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { LibraryPage } from '../LibraryPage';

const mockTranslate = (key: string) => key;
const mockCatalog = jest.fn();
const mockGetView = jest.fn();
const mockOpen = jest.fn();
const mockLoad = jest.fn();
let mockWorkspace = 'workspace';
let mockUser: string | undefined = 'user';
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: mockTranslate, i18n: { language: 'fa' } }),
}));
jest.mock('@/application/session/token', () => ({ getTokenParsed: () => mockUser ? { user: { id: mockUser } } : null }));
jest.mock('@/application/services/domains', () => ({ ViewService: { refreshWorkspaceDatabaseCatalog: (...args: unknown[]) => mockCatalog(...args) } }));
jest.mock('@/application/services/js-services/http/view-api', () => ({ getView: (...args: unknown[]) => mockGetView(...args) }));
jest.mock('@/components/app/app.hooks', () => ({
  useCurrentWorkspaceId: () => mockWorkspace,
  useToView: () => mockOpen,
  useAppFavorites: () => ({ favoriteViews: [{ view_id: 'grid-2' }], loadFavoriteViews: mockLoad }),
  useAppRecent: () => ({ recentViews: [{ view_id: 'grid-1' }], loadRecentViews: mockLoad }),
}));
jest.mock('@/components/_shared/view-icon/PageIcon', () => () => null);
jest.mock('@/components/database/components/field/FieldTypeIcon', () => ({ FieldTypeIcon: () => null }));
jest.mock('../DatabaseDetails', () => ({ DatabaseDetails: () => null }));
jest.mock('../LibraryCatalog', () => ({
  LibraryCatalog: ({ items, onOpen }: { items: { viewId: string; view: { name: string } }[]; onOpen: (id: string) => void }) =>
    items.map((item) => <button key={item.viewId} onClick={() => onOpen(item.viewId)}>{item.view.name}</button>),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockWorkspace = 'workspace';
  mockUser = 'user';
  mockCatalog.mockResolvedValue([
    { database_id: '1', views: [{ view_id: 'page-1', is_container: true }, { view_id: 'grid-1' }] },
    { database_id: '2', views: [{ view_id: 'page-2', is_container: true }, { view_id: 'grid-2' }] },
  ]);
  mockGetView.mockImplementation(async (_workspace, id) => ({ view_id: id, name: id === 'page-1' ? 'اول' : 'دوم' }));
});

it('loads authorized catalog and filters favorite and recent database views', async () => {
  render(<LibraryPage />);
  expect(await screen.findByRole('button', { name: 'اول' })).toBeInTheDocument();
  expect(mockCatalog).toHaveBeenCalledWith('workspace');
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'databaseLibrary.favorites' }), { button: 0, ctrlKey: false });
  expect(await screen.findByRole('button', { name: 'دوم' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'اول' })).not.toBeInTheDocument();
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'databaseLibrary.recent' }), { button: 0, ctrlKey: false });
  fireEvent.click(await screen.findByRole('button', { name: 'اول' }));
  expect(mockOpen).toHaveBeenCalledWith('page-1');
});

it('reports partial failures and refreshes the catalog', async () => {
  mockGetView.mockImplementationOnce(async () => { throw new Error('unavailable'); });
  render(<LibraryPage />);
  expect(await screen.findByRole('alert')).toHaveTextContent('databaseLibrary.partialError');
  fireEvent.click(screen.getByRole('button', { name: 'databaseLibrary.refresh' }));
  await waitFor(() => expect(mockCatalog).toHaveBeenCalledTimes(2));
  expect(await screen.findByRole('button', { name: 'اول' })).toBeInTheDocument();
});

it('does not request data without a signed-in user', () => {
  mockUser = undefined;
  render(<LibraryPage />);
  expect(mockCatalog).not.toHaveBeenCalled();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});
