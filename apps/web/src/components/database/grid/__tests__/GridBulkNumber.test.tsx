import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { GridBulkFields } from '../GridBulkFields';
import { parseGridBulkNumber } from '../grid-bulk-number';

const mockUpdate = jest.fn();

jest.mock('@/application/database-yjs', () => ({
  FieldType: { Number: 1, SingleSelect: 3, MultiSelect: 4, Checkbox: 5 },
  useDatabase: () => ({ get: () => ({ get: () => ({ get: () => 1 }) }) }),
  useDatabaseContext: () => ({ activeViewId: 'grid', canWrite: true }),
  useFieldsSelector: () => [{ fieldId: 'amount', fieldName: 'Amount', fieldType: 1 }],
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
  [' ۱۲٫۵ ', '12.5'], ['١٢٫٥', '12.5'], ['-.5', '-0.5'], ['+۳', '3'], ['۰', '0'], ['1E3', '1000'],
  ['', null], ['12x', null], ['2,000', null], ['1e10000', null], ['--3', null], ['+-3', null], ['0x12', null],
  ['79228162514264337593543950336', null],
])('normalizes only complete, supported numbers: %s', (input, expected) => {
  expect(parseGridBulkNumber(input as string)).toBe(expected);
});

it('writes a localized number to the selected rows and clears only when asked', async () => {
  mockUpdate.mockReset().mockResolvedValue('written');
  const busy = jest.fn();
  render(<GridBulkFields disabled={false} ids={() => ['a', 'b']} onBusyChange={busy} />);

  const field = screen.getByRole('textbox', { name: 'grid.rowSelection.numberValue' });
  const apply = screen.getByRole('button', { name: 'button.apply' }) as HTMLButtonElement;

  fireEvent.change(field, { target: { value: '۱۲ ریال' } });
  expect(apply.disabled).toBe(true);
  fireEvent.click(apply);
  expect(mockUpdate).not.toHaveBeenCalled();

  fireEvent.change(field, { target: { value: '۱۲٫۵' } });
  fireEvent.click(apply);
  await waitFor(() => expect(busy).toHaveBeenLastCalledWith(false));
  expect(mockUpdate.mock.calls.map((call) => call.slice(0, 3))).toEqual([
    ['a', 'amount', '12.5'], ['b', 'amount', '12.5'],
  ]);

  fireEvent.click(screen.getByRole('button', { name: 'grid.rowSelection.clearProperty' }));
  await waitFor(() => expect(busy).toHaveBeenLastCalledWith(false));
  expect(mockUpdate.mock.calls.slice(2).map((call) => call[2])).toEqual(['', '']);
});
