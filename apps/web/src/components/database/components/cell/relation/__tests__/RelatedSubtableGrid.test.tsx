import { fireEvent, render, screen } from '@testing-library/react';
import * as Y from 'yjs';

import type { DatabaseContextState } from '@/application/database-yjs/context';
import type { YDatabaseField, YDoc } from '@/application/types';

import RelatedSubtableGrid from '../RelatedSubtableGrid';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/database/components/database-row/RowPropertyCell', () => () => <span>Cell</span>);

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
