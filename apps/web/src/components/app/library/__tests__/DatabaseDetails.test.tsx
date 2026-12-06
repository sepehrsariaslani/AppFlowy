import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Types, ViewLayout } from '@/application/types';
import { DatabaseDetails } from '../DatabaseDetails';

const mockGetView = jest.fn();
const mockPermission = jest.fn();
const mockUpdate = jest.fn();
const mockInvalidate = jest.fn();
const mockTranslate = (key: string) => key;
let mockCanManage = true;
let mockUserId = 'user';
const baseView = { view_id: 'page', name: 'Table', layout: ViewLayout.Grid, icon: null, children: [], extra: { database_id: 'db', future_key: 'keep', is_space: false }, is_private: false, is_published: false };
const allowed = { object_id: 'db', collab_type: Types.Database, governing_view_id: 'page', access_level: null, can_read: true, can_write: true, can_comment: true, can_share: true };
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockTranslate }) }));
jest.mock('@/components/app/app.hooks', () => ({ useCurrentWorkspaceId: () => 'workspace' }));
jest.mock('@/application/session/token', () => ({ getTokenParsed: () => ({ user: { id: mockUserId } }) }));
jest.mock('@/application/services/js-services/http/view-api', () => ({ getView: (...args: unknown[]) => mockGetView(...args) }));
jest.mock('@/application/services/domains', () => ({ AccessService: { getObjectPermission: (...args: unknown[]) => mockPermission(...args) }, PageService: { update: (...args: unknown[]) => mockUpdate(...args) }, ViewService: { invalidateCache: (...args: unknown[]) => mockInvalidate(...args), invalidateMetadata: jest.fn(), invalidateDatabaseCatalog: jest.fn() } }));
jest.mock('@/components/app/view-actions/useViewActionPermissions', () => ({ useViewActionPermissions: () => ({ canManageViewActions: mockCanManage }) }));

beforeEach(() => { jest.clearAllMocks(); mockCanManage = true; mockUserId = 'user'; mockGetView.mockResolvedValue(baseView); mockPermission.mockResolvedValue(allowed); mockUpdate.mockResolvedValue(undefined); });

async function open() {
  render(<DatabaseDetails databaseId='db' viewId='page' />);
  fireEvent.click(screen.getByTestId('database-details-library'));
  return screen.findByLabelText('databaseLibrary.status');
}

it('saves table properties while preserving unknown metadata', async () => {
  const status = await open();
  fireEvent.change(status, { target: { value: 'Active' } });
  fireEvent.click(screen.getByText('databaseLibrary.addProperty'));
  fireEvent.change(screen.getByLabelText('databaseLibrary.propertyName'), { target: { value: 'Priority' } });
  fireEvent.change(screen.getByLabelText('databaseLibrary.propertyValue'), { target: { value: 'High' } });
  fireEvent.click(screen.getByText('button.save'));
  await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
  expect(mockUpdate.mock.calls[0][2]).toMatchObject({ name: 'Table', extra: { database_id: 'db', future_key: 'keep', hambaft_library: { status: 'Active', properties: [{ name: 'Priority', value: 'High' }] } } });
  expect(mockUpdate.mock.calls[0][2].extra.is_space).toBeUndefined();
});

it('does not overwrite changes made after opening', async () => {
  await open();
  mockGetView.mockResolvedValueOnce({ ...baseView, name: 'Changed elsewhere' });
  fireEvent.click(screen.getByText('button.save'));
  expect(await screen.findByRole('alert')).toHaveTextContent('databaseLibrary.changedElsewhere');
  expect(mockUpdate).not.toHaveBeenCalled();
});

it('does not write when access is revoked during editing', async () => {
  await open();
  mockPermission.mockResolvedValueOnce({ ...allowed, can_share: false });
  fireEvent.click(screen.getByText('button.save'));
  expect(await screen.findByRole('alert')).toHaveTextContent('databaseLibrary.saveError');
  expect(mockUpdate).not.toHaveBeenCalled();
});
