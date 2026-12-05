import { createContext, useCallback, useContext, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { useCellSelector, usePrimaryFieldId, type Row } from '@/application/database-yjs';
import { getRenderedBoardColumns } from '@/application/database-yjs/board-grouping';
import type { DatabaseRowSelection } from '@/components/database/grid/DatabaseBulkSelection';

export function visibleBoardBulkRows(columns: readonly { id: string }[], groupResult: ReadonlyMap<string, Row[]>) {
  const ids = new Set<string>();

  for (const column of getRenderedBoardColumns(columns, groupResult)) {
    for (const row of groupResult.get(column.id) ?? []) {
      if (row.id && row.id !== 'new_card') ids.add(row.id);
    }
  }

  return ids;
}

export const BoardBulkSelectionContext = createContext<{
  selection: DatabaseRowSelection;
  busy: boolean;
  rowIds: ReadonlySet<string>;
} | null>(null);

export function BoardBulkCardCheckbox({ rowId }: { rowId: string }) {
  const mode = useContext(BoardBulkSelectionContext);

  if (!mode?.rowIds.has(rowId)) return null;

  return <BoardBulkCardInput rowId={rowId} selection={mode.selection} busy={mode.busy} />;
}

function BoardBulkCardInput({ rowId, selection, busy }: {
  rowId: string; selection: DatabaseRowSelection; busy: boolean;
}) {
  const { t } = useTranslation();
  const primaryFieldId = usePrimaryFieldId() ?? '';
  const cell = useCellSelector({ rowId, fieldId: primaryFieldId });
  const label = typeof cell?.data === 'string' && cell.data.trim() ? cell.data : t('grid.row.titlePlaceholder');
  const read = useCallback(() => selection.has(rowId), [rowId, selection]);
  const checked = useSyncExternalStore(selection.subscribe, read);

  return (
    <div className='px-3 pt-2'>
      <input type='checkbox' aria-label={label} checked={checked} disabled={busy}
        className='h-4 w-4 accent-fill-theme-thick'
        onChange={() => { if (!busy) selection.toggle(rowId); }} />
    </div>
  );
}
