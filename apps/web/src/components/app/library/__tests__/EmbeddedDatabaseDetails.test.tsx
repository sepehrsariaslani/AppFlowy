import { act, fireEvent, render, screen } from '@testing-library/react';
import { EmbeddedDatabaseDetails } from '../EmbeddedDatabaseDetails';

const mockGetDetails = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'fa-IR' } }) }));
jest.mock('@/components/app/app.hooks', () => ({ useCurrentWorkspaceId: () => 'workspace' }));
jest.mock('../native-database-library', () => ({ getNativeLibraryDatabaseDetails: (...args: unknown[]) => mockGetDetails(...args) }));

beforeEach(() => {
  jest.clearAllMocks();
  mockGetDetails.mockResolvedValue([
    { id: 'owner', name: 'مالک', fieldType: 'RichText', value: 'سپهر' },
    { id: 'added-column', name: 'اولویت', fieldType: 'Number', value: 3 },
  ]);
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
