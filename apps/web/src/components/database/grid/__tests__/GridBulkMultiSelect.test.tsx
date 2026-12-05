import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { GridBulkFields } from '../GridBulkFields';

const mockUpdate = jest.fn();
let mockIds: string[];
let mockOptions: Array<{ id: string; name: string }>;

jest.mock('@/application/database-yjs', () => {
  const field = { get: () => 4 };
  const fields = { get: () => field };

  return {
    FieldType: { Checkbox: 5, SingleSelect: 3, MultiSelect: 4 },
    parseSelectOptionTypeOptions: () => ({ options: mockOptions }),
    useDatabase: () => ({ get: () => fields }),
    useDatabaseContext: () => ({ activeViewId: 'grid', canWrite: true }),
    useFieldsSelector: () => [{ fieldId: 'labels', fieldName: 'Labels', fieldType: 4 }],
    useReadOnly: () => false,
    useSelectFieldOptions: () => [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }],
  };
});
jest.mock('@/application/database-yjs/dispatch/cell', () => ({ useUpdateAnyCellDispatch: () => mockUpdate }));
jest.mock('@/application/database-yjs/history', () => ({ createDatabaseHistoryGroup: () => ({}) }));
jest.mock('@/components/ui/popover', () => ({
  Popover: ({ children }: { children: React.ReactNode }) => children,
  PopoverContent: ({ children }: { children: React.ReactNode }) => children,
  PopoverTrigger: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

function chooseOptions() {
  fireEvent.click(screen.getByRole('checkbox', { name: 'Alpha' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Beta' }));
  fireEvent.click(screen.getByRole('button', { name: 'button.apply' }));
}

describe('Grid bulk select options', () => {
  beforeEach(() => {
    mockIds = ['row-1', 'row-2'];
    mockOptions = [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }];
    mockUpdate.mockReset().mockImplementation(async (_id, _field, _value, { shouldWrite }) =>
      shouldWrite() ? 'written' : 'cancelled'
    );
  });

  it('replaces both rows in one history group and requires an explicit clear', async () => {
    const busy = jest.fn();
    render(<GridBulkFields disabled={false} ids={() => mockIds} onBusyChange={busy} />);

    expect((screen.getByRole('button', { name: 'button.apply' }) as HTMLButtonElement).disabled).toBe(true);
    chooseOptions();
    await waitFor(() => expect(busy).toHaveBeenLastCalledWith(false));
    expect(mockUpdate.mock.calls.map(([id, field, value]) => [id, field, value])).toEqual([
      ['row-1', 'labels', 'a,b'], ['row-2', 'labels', 'a,b'],
    ]);
    expect(mockUpdate.mock.calls[0][3].historyGroup).toBe(mockUpdate.mock.calls[1][3].historyGroup);

    fireEvent.click(screen.getByRole('button', { name: 'grid.rowSelection.clearProperty' }));
    await waitFor(() => expect(busy).toHaveBeenLastCalledWith(false));
    expect(mockUpdate.mock.calls.slice(2).map((call) => call[2])).toEqual(['', '']);
  });

  it('cancels deferred writes after the selection changes instead of writing hidden rows', async () => {
    const busy = jest.fn();
    let guardValue: boolean | undefined;
    mockUpdate.mockImplementationOnce(async (_id, _field, _value, { shouldWrite }) => {
      mockIds = ['row-1'];
      guardValue = shouldWrite();
      return guardValue ? 'written' : 'cancelled';
    });
    render(<GridBulkFields disabled={false} ids={() => mockIds} onBusyChange={busy} />);
    chooseOptions();
    await waitFor(() => expect(busy).toHaveBeenLastCalledWith(false));
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(guardValue).toBe(false);
  });

  it('refuses to write options that disappeared after opening the editor', async () => {
    const busy = jest.fn();
    render(<GridBulkFields disabled={false} ids={() => mockIds} onBusyChange={busy} />);
    mockOptions = mockOptions.slice(0, 1);
    chooseOptions();
    await waitFor(() => expect(busy).toHaveBeenLastCalledWith(false));
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('sends add and remove intent separately from replacement and hides clear while patching', async () => {
    const busy = jest.fn();
    render(<GridBulkFields disabled={false} ids={() => mockIds} onBusyChange={busy} />);

    fireEvent.change(screen.getByRole('combobox', { name: 'grid.rowSelection.multiOperation' }), { target: { value: 'add' } });
    expect(screen.queryByRole('button', { name: 'grid.rowSelection.clearProperty' })).toBeNull();
    chooseOptions();
    await waitFor(() => expect(busy).toHaveBeenLastCalledWith(false));
    expect(mockUpdate.mock.calls.slice(0, 2).map((call) => call[3].multiSelectPatch)).toEqual(['add', 'add']);

    fireEvent.change(screen.getByRole('combobox', { name: 'grid.rowSelection.multiOperation' }), { target: { value: 'remove' } });
    chooseOptions();
    await waitFor(() => expect(busy).toHaveBeenLastCalledWith(false));
    expect(mockUpdate.mock.calls.slice(2).map((call) => call[3].multiSelectPatch)).toEqual(['remove', 'remove']);
  });
});
