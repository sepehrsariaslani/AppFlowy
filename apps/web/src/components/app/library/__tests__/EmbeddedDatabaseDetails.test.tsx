import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { EmbeddedDatabaseDetails } from '../EmbeddedDatabaseDetails';

const mockGetDetails = jest.fn();
const mockSyncLibrary = jest.fn();
const mockUpdate = jest.fn();
const mockAdd = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'fa-IR' } }) }));
jest.mock('@/application/session/token', () => ({ getTokenParsed: () => ({ user: { id: 'user' } }) }));
jest.mock('@/components/app/app.hooks', () => ({ useCurrentWorkspaceId: () => 'workspace' }));
jest.mock('../native-database-library', () => ({
  getNativeLibraryDatabaseDetails: (...args: unknown[]) => mockGetDetails(...args),
  syncNativeLibrary: (...args: unknown[]) => mockSyncLibrary(...args),
  updateNativeLibraryProperty: (...args: unknown[]) => mockUpdate(...args),
  addNativeLibraryProperty: (...args: unknown[]) => mockAdd(...args),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockSyncLibrary.mockResolvedValue('library-view');
  mockGetDetails.mockResolvedValue({ canEdit: true, rowRevision: 'a'.repeat(64), properties: [
    { id: 'owner', name: 'مالک', fieldType: 'RichText', value: 'سپهر', editable: true },
    { id: 'added-column', name: 'اولویت', fieldType: 'Number', value: 3, editable: true },
  ] });
  mockUpdate.mockResolvedValue(undefined);
  mockAdd.mockResolvedValue(undefined);
});

it('shows live native Library columns and values horizontally', async () => {
  render(<EmbeddedDatabaseDetails databaseId='db' />);

  const summary = await screen.findByTestId('database-details-summary');

  expect(summary.className).toContain('flex-wrap');
  expect(screen.getByText('مالک')).toBeTruthy();
  expect(screen.getByText('سپهر')).toBeTruthy();
  expect(screen.getByText('اولویت')).toBeTruthy();
  expect(screen.getByText('3')).toBeTruthy();
  expect(mockGetDetails).toHaveBeenCalledWith('workspace', 'db', expect.any(AbortSignal));
  expect(mockSyncLibrary).toHaveBeenCalledWith('workspace');
  expect(mockSyncLibrary.mock.invocationCallOrder[0]).toBeLessThan(mockGetDetails.mock.invocationCallOrder[0]);
  expect(screen.getByTestId('database-details-add-property')).toBeTruthy();
});

it('opens an inline property editor and saves the value with its displayed row revision', async () => {
  render(<EmbeddedDatabaseDetails databaseId='db' />);

  fireEvent.click(await screen.findByRole('button', { name: 'databaseLibrary.editProperty مالک' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'مالک' }), { target: { value: 'سپهر جدید' } });
  fireEvent.click(screen.getByRole('button', { name: 'button.save' }));

  await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith('workspace', 'db', 'owner', 'سپهر جدید', 'a'.repeat(64)));
});

it('adds a field from the embedded summary so it is shared with the Library table', async () => {
  render(<EmbeddedDatabaseDetails databaseId='db' />);

  fireEvent.click(await screen.findByTestId('database-details-add-property'));
  const dialog = screen.getByRole('dialog');

  fireEvent.change(within(dialog).getByRole('textbox', { name: 'databaseLibrary.propertyName' }), { target: { value: 'اولویت تازه' } });
  fireEvent.change(within(dialog).getByRole('combobox', { name: 'databaseLibrary.propertyType.label' }), { target: { value: 'number' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'databaseLibrary.addProperty' }));

  await waitFor(() => expect(mockAdd).toHaveBeenCalledWith('workspace', 'اولویت تازه', 'number', expect.any(String)));
});

it('refreshes the Library properties when the app regains focus', async () => {
  render(<EmbeddedDatabaseDetails databaseId='db' />);
  await screen.findByText('اولویت');

  await act(async () => {
    fireEvent.focus(window);
    await Promise.resolve();
  });

  expect(mockGetDetails).toHaveBeenCalledTimes(2);
});

it('shows a retry when Library synchronization fails before loading the row', async () => {
  mockSyncLibrary.mockRejectedValueOnce(new Error('offline'));
  render(<EmbeddedDatabaseDetails databaseId='db' />);

  expect((await screen.findByRole('alert')).textContent).toContain('databaseLibrary.loadError');
  expect(mockGetDetails).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'databaseLibrary.reload' }));

  await screen.findByText('اولویت');
  expect(mockSyncLibrary).toHaveBeenCalledTimes(2);
});
