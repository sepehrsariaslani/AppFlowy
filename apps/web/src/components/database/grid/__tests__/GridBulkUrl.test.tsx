import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { GridBulkFields } from '../GridBulkFields';
import { parseGridBulkUrl } from '../grid-bulk-url';

const mockUpdate = jest.fn();

jest.mock('@/application/database-yjs', () => ({
  FieldType: { Number: 1, SingleSelect: 3, MultiSelect: 4, Checkbox: 5, URL: 6 },
  useDatabase: () => ({ get: () => ({ get: () => ({ get: () => 6 }) }) }),
  useDatabaseContext: () => ({ activeViewId: 'grid', canWrite: true }),
  useFieldsSelector: () => [{ fieldId: 'link', fieldName: 'Link', fieldType: 6 }],
  useReadOnly: () => false,
  useSelectFieldOptions: () => [],
}));
jest.mock('@/application/database-yjs/dispatch/cell', () => ({ useUpdateAnyCellDispatch: () => mockUpdate }));
jest.mock('@/application/database-yjs/history', () => ({ createDatabaseHistoryGroup: () => ({}) }));
jest.mock('@/components/ui/popover', () => ({
  Popover: ({ children }: { children: React.ReactNode }) => children,
  PopoverContent: ({ children }: { children: React.ReactNode }) => children,
  PopoverTrigger: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

it.each([
  [' https://example.com/الف?q=a,b#part ', 'https://example.com/الف?q=a,b#part'],
  ['http://[::1]:8080/path', 'http://[::1]:8080/path'],
  ['', null], ['/relative', null], ['//example.com', null], ['https:/example.com', null],
  ['https:///example.com', null], ['https://', null], ['https://example.com:65536', null],
  ['https://user:secret@example.com', null], ['https://@example.com', null],
  ['https://example.com/a b', null], ['https://example.com/a\\b', null],
  ['javascript:alert(1)', null], ['ftp://example.com', null],
])('validates without normalizing a stored link: %s', (input, expected) => {
  expect(parseGridBulkUrl(input as string)).toBe(expected);
});

it('writes one link to each selected row and never clears on invalid input', async () => {
  mockUpdate.mockReset().mockImplementation(async (_row, _field, _value, options) =>
    options.shouldWrite() ? 'written' : 'skipped'
  );
  const busy = jest.fn();
  render(<GridBulkFields disabled={false} ids={() => ['a', 'b']} onBusyChange={busy} />);

  const field = screen.getByRole('textbox', { name: 'grid.rowSelection.urlValue' });
  const apply = screen.getByRole('button', { name: 'button.apply' }) as HTMLButtonElement;

  fireEvent.change(field, { target: { value: 'https://user@example.com' } });
  expect(apply.disabled).toBe(true);
  fireEvent.click(apply);
  expect(mockUpdate).not.toHaveBeenCalled();

  fireEvent.change(field, { target: { value: ' https://example.com/a,b ' } });
  fireEvent.click(apply);
  await waitFor(() => expect(busy).toHaveBeenLastCalledWith(false));
  expect(mockUpdate.mock.calls.map((call) => call.slice(0, 3))).toEqual([
    ['a', 'link', 'https://example.com/a,b'], ['b', 'link', 'https://example.com/a,b'],
  ]);

  fireEvent.click(screen.getByRole('button', { name: 'grid.rowSelection.clearProperty' }));
  await waitFor(() => expect(busy).toHaveBeenLastCalledWith(false));
  expect(mockUpdate.mock.calls.slice(2).map((call) => call[2])).toEqual(['', '']);
});

it('stops a pending bulk link update when the row selection changes', async () => {
  let selection = ['a', 'b'];
  const writes: string[] = [];

  mockUpdate.mockReset().mockImplementation(async (row, _field, _value, options) => {
    selection = ['c', 'd'];
    if (!options.shouldWrite()) return 'skipped';

    writes.push(row);
    return 'written';
  });
  const busy = jest.fn();
  render(<GridBulkFields disabled={false} ids={() => selection} onBusyChange={busy} />);

  fireEvent.change(screen.getByRole('textbox', { name: 'grid.rowSelection.urlValue' }), { target: { value: 'https://example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'button.apply' }));
  await waitFor(() => expect(busy).toHaveBeenLastCalledWith(false));

  expect(mockUpdate).toHaveBeenCalledTimes(1);
  expect(writes).toEqual([]);
});

it('does not dispatch bulk edits above the installed 1000-row limit', () => {
  mockUpdate.mockReset();
  const ids = Array.from({ length: 1001 }, (_, index) => 'row-' + index);

  render(<GridBulkFields disabled={false} ids={() => ids} onBusyChange={jest.fn()} />);
  fireEvent.change(screen.getByRole('textbox', { name: 'grid.rowSelection.urlValue' }), { target: { value: 'https://example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'button.apply' }));

  expect(mockUpdate).not.toHaveBeenCalled();
  expect(ids).toHaveLength(1001);
});
