import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { createRowSelection, GridRowCheckbox, GridRowSelectionContext, GridSelectionSummary } from '../GridRowSelection';

jest.mock('@/components/database/grid/GridBulkFields', () => ({ GridBulkFields: () => null }));

const mockDelete = jest.fn();
let mockReadOnly = false;
jest.mock('@/application/database-yjs', () => ({ useReadOnly: () => mockReadOnly, useDatabaseContext: () => ({ canWrite: !mockReadOnly }) }));
jest.mock('@/application/database-yjs/dispatch', () => ({ useTrashAwareDeleteRowsDispatch: () => mockDelete }));
jest.mock('@/components/database/grid/useGridContext', () => ({ useGridContext: () => ({ rows: [{ type: 'row', rowId: 'a' }, { type: 'row', rowId: 'b' }] }) }));
jest.mock('@/components/database/components/grid/grid-row', () => ({ RenderRowType: { Row: 'row' } }));
jest.mock('@/components/_shared/modal/ConfirmModal', () => ({ ConfirmModal: ({ onConfirm }: { onConfirm: () => void }) => <button onClick={onConfirm}>Confirm</button> }));
jest.mock('sonner', () => ({ toast: { error: jest.fn() } }));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, values?: { count?: number }) => `${key}:${values?.count ?? ''}` }),
}));

it('selects separate rows, keeps duplicate representations in sync, and clears the selection', () => {
  const selection = createRowSelection();

  render(
    <GridRowSelectionContext.Provider value={selection}>
      <GridSelectionSummary />
      <GridRowCheckbox rowId='a' />
      <GridRowCheckbox rowId='a' />
      <GridRowCheckbox rowId='b' />
    </GridRowSelectionContext.Provider>
  );
  const boxes = screen.getAllByRole<HTMLInputElement>('checkbox');

  fireEvent.click(boxes[0]);
  expect(boxes[1].checked).toBe(true);
  fireEvent.click(boxes[2]);
  expect(screen.getByRole('status').textContent).toContain('grid.rowSelection.count:2');
  fireEvent.click(screen.getByRole('button', { name: 'grid.rowSelection.clear:' }));
  expect(boxes.every((box) => !box.checked)).toBe(true);
  expect(screen.queryByRole('status')).toBeNull();
});

it('selects visible rows and deletes only after confirmation', async () => {
  mockReadOnly = false;
  mockDelete.mockReset().mockResolvedValue(undefined);
  const selection = createRowSelection();

  render(<GridRowSelectionContext.Provider value={selection}><GridSelectionSummary /><GridRowCheckbox rowId='a' /></GridRowSelectionContext.Provider>);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'grid.rowSelection.selectVisible:' }));
  expect(selection.ids()).toEqual(['a', 'b']);
  fireEvent.click(screen.getByRole('button', { name: 'grid.rowSelection.delete:' }));
  expect(mockDelete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() => expect(mockDelete).toHaveBeenCalledWith(['a', 'b']));
  await waitFor(() => expect(selection.count()).toBe(0));
});

it('keeps selection if deletion fails and prevents deletion in read-only mode', async () => {
  mockReadOnly = false;
  mockDelete.mockReset().mockRejectedValue(new Error('failed'));
  const selection = createRowSelection();

  selection.toggle('a');
  const { rerender } = render(<GridRowSelectionContext.Provider value={selection}><GridSelectionSummary /></GridRowSelectionContext.Provider>);
  fireEvent.click(screen.getByRole('button', { name: 'grid.rowSelection.delete:' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() => expect(mockDelete).toHaveBeenCalledTimes(1));
  expect(selection.has('a')).toBe(true);
  mockReadOnly = true;
  rerender(<GridRowSelectionContext.Provider value={selection}><GridSelectionSummary /></GridRowSelectionContext.Provider>);
  expect(screen.queryByRole('button', { name: 'grid.rowSelection.delete:' })).toBeNull();
});

it('removes selection for rows no longer present', () => {
  const selection = createRowSelection();

  selection.toggle('a');
  selection.toggle('b');
  selection.retain(new Set(['b']));
  expect(selection.has('a')).toBe(false);
  expect(selection.has('b')).toBe(true);
});
