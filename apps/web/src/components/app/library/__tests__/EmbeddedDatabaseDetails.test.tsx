import { render, screen, waitFor } from '@testing-library/react';
import { ViewLayout } from '@/application/types';
import { EmbeddedDatabaseDetails } from '../EmbeddedDatabaseDetails';

const mockGetCatalog = jest.fn();
const mockGetView = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/app.hooks', () => ({ useCurrentWorkspaceId: () => 'workspace' }));
jest.mock('@/application/session/token', () => ({ getTokenParsed: () => ({ user: { id: 'user' } }) }));
jest.mock('@/application/services/domains', () => ({
  ViewService: { getWorkspaceDatabaseCatalog: (...args: unknown[]) => mockGetCatalog(...args) },
  AccessService: {},
  PageService: {},
}));
jest.mock('@/application/services/js-services/http/view-api', () => ({ getView: (...args: unknown[]) => mockGetView(...args) }));
jest.mock('../databaseLibrary', () => ({
  libraryDatabaseEntries: () => [{ databaseId: 'db', viewId: 'canonical', viewIds: ['view'] }],
  readLibraryDetails: () => ({
    version: 1,
    owner: 'Sepehr',
    status: 'Active',
    description: '',
    properties: [{ id: 'priority', name: 'Priority', value: 'High' }],
  }),
}));
jest.mock('@/components/app/view-actions/useViewActionPermissions', () => ({
  useViewActionPermissions: () => ({ canManageViewActions: true }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockGetCatalog.mockResolvedValue([{ database_id: 'db' }]);
  mockGetView.mockResolvedValue({
    view_id: 'canonical',
    name: 'Content',
    layout: ViewLayout.Grid,
    icon: null,
    children: [],
    extra: { database_id: 'db' },
    is_private: false,
    is_published: false,
  });
});

it('shows database metadata horizontally and removes its details button', async () => {
  render(<EmbeddedDatabaseDetails databaseId='db' viewId='view' />);

  const summary = await screen.findByTestId('database-details-summary');

  expect(summary.className).toContain('flex-wrap');
  await waitFor(() => expect(screen.getByText('Sepehr')).toBeTruthy());
  expect(screen.getByText('databaseLibrary.owner')).toBeTruthy();
  expect(screen.getByText('Active')).toBeTruthy();
  expect(screen.getByText('Priority')).toBeTruthy();
  expect(screen.getByText('High')).toBeTruthy();
  expect(screen.queryByTestId('database-details-page')).toBeNull();
  expect(screen.queryByTestId('database-details-library')).toBeNull();
});
