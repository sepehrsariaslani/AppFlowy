import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { GridBulkFields } from '../GridBulkFields';

const mockUpdate = jest.fn();
const mockSuccess = jest.fn();
const mockError = jest.fn();
let mockStatusType = 3;
const mockFields = [
  { fieldId: 'status', fieldName: 'Status', fieldType: 3, isPrimary: false },
  { fieldId: 'done', fieldName: 'Done', fieldType: 5, isPrimary: false },
  { fieldId: 'formula', fieldName: 'Formula', fieldType: 19, isPrimary: false },
];

jest.mock('@/application/database-yjs', () => ({
  FieldType: { SingleSelect: 3, Checkbox: 5 },
  useDatabaseContext: () => ({ activeViewId: 'grid', canWrite: true }),
  useReadOnly: () => false,
  useFieldsSelector: () => mockFields,
  useDatabase: () => ({ get: () => ({ get: (id: string) => ({ get: () => id === 'status' ? mockStatusType : 5 }) }) }),
  parseSelectOptionTypeOptions: () => ({ options: [{ id: 'done-option' }] }),
  useSelectFieldOptions: () => [{ id: 'done-option', name: 'Done option' }],
}));
jest.mock('@/application/database-yjs/dispatch/cell', () => ({ useUpdateAnyCellDispatch: () => mockUpdate }));
jest.mock('@/application/database-yjs/history', () => ({ createDatabaseHistoryGroup: () => ({ group: true }) }));
jest.mock('sonner', () => ({ toast: { success: (...args: unknown[]) => mockSuccess(...args), error: (...args: unknown[]) => mockError(...args) } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, values?: { count?: number }) => `${key}:${values?.count ?? ''}` }) }));
jest.mock('@/components/ui/popover', () => ({
  Popover: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PopoverContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PopoverTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

beforeEach(() => { mockStatusType = 3; mockUpdate.mockReset(); mockSuccess.mockReset(); mockError.mockReset(); });

it('updates only the selected rows using the same undo group and reports partial failure', async () => {
  mockUpdate.mockResolvedValueOnce('written').mockResolvedValueOnce(undefined);
  render(<GridBulkFields ids={() => ['a', 'b']} disabled={false} onBusyChange={() => undefined} />);
  expect(screen.queryByRole('button', { name: 'Formula' })).toBeNull();
  fireEvent.click(screen.getAllByRole('button', { name: 'Done option' })[0]);
  await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(2));
  expect(mockUpdate).toHaveBeenNthCalledWith(1, 'a', 'status', 'done-option', { historyGroup: { group: true }, shouldWrite: expect.any(Function) });
  expect(mockUpdate.mock.calls[0][3].historyGroup).toBe(mockUpdate.mock.calls[1][3].historyGroup);
  await waitFor(() => expect(mockError).toHaveBeenCalledWith('grid.rowSelection.updateFailed:1'));
  expect(mockSuccess).not.toHaveBeenCalled();
});

it('sets checkboxes using the stored values and does not write while disabled', async () => {
  mockUpdate.mockResolvedValue('written');
  const { rerender } = render(<GridBulkFields ids={() => ['a', 'b']} disabled onBusyChange={() => undefined} />);
  fireEvent.click(screen.getByRole('button', { name: 'grid.rowSelection.checked:' }));
  expect(mockUpdate).not.toHaveBeenCalled();
  rerender(<GridBulkFields ids={() => ['a', 'b']} disabled={false} onBusyChange={() => undefined} />);
  fireEvent.click(screen.getByRole('button', { name: 'grid.rowSelection.checked:' }));
  await waitFor(() => expect(mockSuccess).toHaveBeenCalledWith('grid.rowSelection.updated:2'));
  expect(mockUpdate.mock.calls.map((call) => call.slice(0, 3))).toEqual([['a', 'done', 'Yes'], ['b', 'done', 'Yes']]);
});

it('stops remaining writes when the property type changes during an update', async () => {
  mockUpdate.mockImplementationOnce(async () => { mockStatusType = 1; return 'written'; });
  render(<GridBulkFields ids={() => ['a', 'b']} disabled={false} onBusyChange={() => undefined} />);
  fireEvent.click(screen.getAllByRole('button', { name: 'Done option' })[0]);
  await waitFor(() => expect(mockError).toHaveBeenCalledWith('grid.rowSelection.updateFailed:1'));
  expect(mockUpdate).toHaveBeenCalledTimes(1);
});
