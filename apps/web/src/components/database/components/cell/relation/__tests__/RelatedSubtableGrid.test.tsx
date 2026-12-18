import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';

import type { DatabaseContextState } from '@/application/database-yjs/context';
import type { YDatabaseField, YDoc } from '@/application/types';

import RelatedSubtableGrid from '../RelatedSubtableGrid';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/database/components/database-row/RowPropertyCell', () => () => <span>Cell</span>);
const mockDelete = jest.fn();
const mockUnlink = jest.fn();
const mockActions = { mode: 'owned' as 'owned' | 'linked', validate: jest.fn(), unlink: mockUnlink };
jest.mock('@/application/database-yjs/relation/useRelatedSubtableRowActions', () => ({
  useRelatedSubtableRowActions: () => mockActions,
}));
jest.mock('@/application/database-yjs/dispatch', () => ({ useTrashAwareDeleteRowsDispatch: () => mockDelete }));
jest.mock('@/components/_shared/modal/ConfirmModal', () => ({
  ConfirmModal: ({ title, onConfirm }: { title: string; onConfirm: () => void }) =>
    <button onClick={onConfirm}>{title}-confirm</button>,
}));

it('offers keyboard-accessible moves within the displayed items and respects read-only access', () => {
  const doc = new Y.Doc() as YDoc;
  const rows = { a: new Y.Doc() as YDoc, b: new Y.Doc() as YDoc };
  const move = jest.fn();
  const props = {
    context: {} as DatabaseContextState, databaseDoc: doc, viewId: 'view', rows, rowIds: ['a', 'b'],
    columns: [{ id: 'name', name: 'Name', field: new Y.Map() as YDatabaseField }],
    canWrite: true, onMoveRow: move, renderReadOnlyCell: () => 'Read only',
  };
  const { rerender, unmount } = render(<table><RelatedSubtableGrid {...props} /></table>);

  try {
    const up = screen.getAllByRole('button', { name: 'relatedSubtables.moveRowUp' });
    const down = screen.getAllByRole('button', { name: 'relatedSubtables.moveRowDown' });

    expect((up[0] as HTMLButtonElement).disabled).toBe(true);
    expect((down[1] as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(down[0]);
    fireEvent.click(up[1]);
    expect(move.mock.calls).toEqual([['a', 'down'], ['b', 'up']]);
    rerender(<table><RelatedSubtableGrid {...props} canWrite={false} /></table>);
    expect(screen.queryByRole('button', { name: 'relatedSubtables.moveRowUp' })).toBeNull();
  } finally { unmount(); doc.destroy(); Object.values(rows).forEach((row) => row.destroy()); }
});

it('edits owned rows and confirms deletion or removes only a shared link', async () => {
  const doc = new Y.Doc() as YDoc;
  const rows = { a: new Y.Doc() as YDoc };
  const open = jest.fn();
  const props = {
    context: {} as DatabaseContextState, databaseDoc: doc, viewId: 'view', rows, rowIds: ['a'],
    sourceRowId: 'parent', sourceFieldId: 'relation',
    columns: [{ id: 'name', name: 'Name', field: new Y.Map() as YDatabaseField }],
    canWrite: true, onOpenRow: open, renderReadOnlyCell: () => 'Read only',
  };

  mockDelete.mockReset().mockResolvedValue(undefined);
  mockUnlink.mockReset().mockResolvedValue(undefined);
  mockActions.mode = 'owned';
  const { rerender, unmount } = render(<table><RelatedSubtableGrid {...props} /></table>);

  try {
    fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.editRow' }));
    expect(open).toHaveBeenCalledWith('a', mockActions);
    fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.deleteRow' }));
    expect(mockDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.deleteRow-confirm' }));
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith(['a']));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'relatedSubtables.deleteRow-confirm' })).toBeNull());

    mockActions.mode = 'linked';
    rerender(<table><RelatedSubtableGrid {...props} /></table>);
    fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.unlinkRow' }));
    fireEvent.click(screen.getByRole('button', { name: 'relatedSubtables.unlinkRow-confirm' }));
    await waitFor(() => expect(mockUnlink).toHaveBeenCalledWith('a'));
    expect(mockDelete).toHaveBeenCalledTimes(1);
    rerender(<table><RelatedSubtableGrid {...props} canWrite={false} /></table>);
    expect(screen.queryByRole('button', { name: 'relatedSubtables.unlinkRow' })).toBeNull();
  } finally { unmount(); doc.destroy(); rows.a.destroy(); }
});
