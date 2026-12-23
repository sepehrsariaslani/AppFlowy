import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ViewLayout } from '@/application/types';

import { LibraryTableActions } from '../LibraryTableActions';
import { openNativeLibrary } from '../native-database-library';

const mockAdd = jest.fn();
const mockApi = jest.fn();
const mockNavigate = jest.fn();
let mockCanCreate = false;

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'fa' } }),
}));
jest.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));
jest.mock('@/application/session/token', () => ({ getTokenParsed: () => ({ user: { id: 'user' } }) }));
jest.mock('@/components/app/app.hooks', () => ({
  useCurrentWorkspaceId: () => 'workspace',
  useAppOperations: () => ({ addPage: mockAdd }),
  useAppOutline: () => [{ view_id: 'space', name: 'فضا', is_space: true, children: [] }],
}));
jest.mock('@/components/app/agents/api', () => ({ agentApi: (...args: unknown[]) => mockApi(...args) }));
jest.mock('@/components/app/view-actions/useViewActionPermissions', () => ({
  useViewActionPermissions: () => ({
    hasLoadedViewActionPermissions: true, isLoadingViewActionPermissions: false, canCreateViewActions: mockCanCreate,
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockCanCreate = false;
  mockAdd.mockResolvedValue({ view_id: 'new-view' });
  mockApi.mockResolvedValue({ viewId: 'native', more: false });
});

it('creates a real grid only in a space with confirmed creation permission', async () => {
  render(<LibraryTableActions native />);
  fireEvent.click(screen.getByRole('button', { name: 'databaseLibrary.newTable' }));
  fireEvent.change(screen.getByLabelText('databaseLibrary.name'), { target: { value: 'جدول من' } });
  fireEvent.change(screen.getByLabelText('databaseLibrary.space'), { target: { value: 'space' } });
  const submit = screen.getByRole('button', { name: 'databaseLibrary.newTable' });

  expect((submit as HTMLButtonElement).disabled).toBe(true);
  expect(mockAdd).not.toHaveBeenCalled();
  mockCanCreate = true;
  fireEvent.change(screen.getByLabelText('databaseLibrary.space'), { target: { value: '' } });
  fireEvent.change(screen.getByLabelText('databaseLibrary.space'), { target: { value: 'space' } });
  fireEvent.click(screen.getByRole('button', { name: 'databaseLibrary.newTable' }));
  await waitFor(() => expect(mockAdd).toHaveBeenCalledWith('space', {
    layout: ViewLayout.Grid, name: 'جدول من', prev_view_id: undefined,
  }));
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith(
    'workspace', 'database-library/native', 'POST', { create: false, locale: 'fa', syncIndex: true }, undefined
  ));
});

it('continues indexing in bounded batches without repeating setup', async () => {
  mockApi.mockResolvedValueOnce({ viewId: 'native', more: true });
  await expect(openNativeLibrary('workspace', true, 'fa')).resolves.toBe('native');
  expect(mockApi.mock.calls.map(call => call[3].create)).toEqual([true, false]);
});

it('indexes on opening the native view and does not offer a link back to the old catalog', async () => {
  render(<LibraryTableActions native />);
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith(
    'workspace', 'database-library/native', 'POST', { create: false, locale: 'fa', syncIndex: true }, undefined
  ));
  expect(screen.queryByRole('button', { name: 'databaseLibrary.all' })).toBeNull();
  expect(screen.getByRole('button', { name: 'databaseLibrary.newTable' })).toBeTruthy();
});
