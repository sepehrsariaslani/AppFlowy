import { createContext, useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { GridBulkFields } from '@/components/database/grid/GridBulkFields';
import { GRID_BULK_EDIT_MAX_ROWS } from '@/components/database/grid/grid-bulk-limits';
import { createRowSelection } from '@/components/database/grid/row-selection-store';

type CalendarSelection = ReturnType<typeof createRowSelection>;

export const CalendarBulkSelectionContext = createContext<{
  selection: CalendarSelection;
  busy: boolean;
  rowIds: ReadonlySet<string>;
} | null>(null);

export function useCalendarBulkSelection({ canSelect, rowIds, scope }: {
  canSelect: boolean;
  rowIds: ReadonlySet<string>;
  scope: unknown;
}) {
  // An active mode and its selection belong to one mounted calendar view.
  const selection = useMemo(() => {
    void scope;
    return createRowSelection();
  }, [scope]);
  const [activeSelection, setActiveSelection] = useState<CalendarSelection | null>(null);
  const [busy, setBusy] = useState(false);
  const currentRange = useRef('');
  const active = canSelect && activeSelection === selection;
  const stop = useCallback(() => {
    selection.clear();
    setActiveSelection(null);
  }, [selection]);
  const changeRange = useCallback((range: string) => {
    if (currentRange.current === range) return;
    currentRange.current = range;
    stop();
  }, [stop]);

  useLayoutEffect(() => {
    if (!canSelect) stop();
    else selection.retain(new Set(rowIds));
  }, [canSelect, rowIds, selection, stop]);

  return {
    active, busy, selection, stop, changeRange, setBusy,
    start: () => { if (canSelect && !busy) setActiveSelection(selection); },
  };
}

export function CalendarBulkToolbar({ canSelect, mode }: {
  canSelect: boolean;
  mode: ReturnType<typeof useCalendarBulkSelection>;
}) {
  const { t } = useTranslation();
  const count = useSyncExternalStore(mode.selection.subscribe, mode.selection.count);

  if (!canSelect) return null;
  return (
    <div className='mx-4 my-1 flex flex-wrap items-center gap-2 text-sm' data-testid='calendar-bulk-toolbar'>
      {!mode.active ? (
        <button type='button' className='rounded px-2 py-1 text-text-action hover:bg-fill-content-hover' disabled={mode.busy} onClick={mode.start}>
          {t('grid.rowSelection.begin')}
        </button>
      ) : (
        <>
          <span role='status'>{t('grid.rowSelection.count', { count })}</span>
          {count > GRID_BULK_EDIT_MAX_ROWS
            ? <span>{t('grid.rowSelection.bulkEditTooMany', { count: GRID_BULK_EDIT_MAX_ROWS })}</span>
            : count > 0 && <GridBulkFields ids={mode.selection.ids} disabled={mode.busy} onBusyChange={mode.setBusy} />}
          <button type='button' className='rounded px-2 py-1 text-text-action hover:bg-fill-content-hover' disabled={mode.busy || !count} onClick={mode.selection.clear}>
            {t('grid.rowSelection.clear')}
          </button>
          <button type='button' className='rounded px-2 py-1 text-text-action hover:bg-fill-content-hover' disabled={mode.busy} onClick={mode.stop}>
            {t('button.done')}
          </button>
        </>
      )}
    </div>
  );
}

export function CalendarSelectionCard({ rowId, title, selection, busy }: {
  rowId: string; title: string; selection: CalendarSelection; busy: boolean;
}) {
  const { t } = useTranslation();
  const read = useCallback(() => selection.has(rowId), [rowId, selection]);
  const checked = useSyncExternalStore(selection.subscribe, read);
  const label = title || t('grid.row.titlePlaceholder');

  return (
    <label className='flex h-full min-h-5 max-w-full cursor-pointer items-center gap-1 truncate rounded bg-fill-content-hover px-1 text-xs text-text-primary'>
      <input type='checkbox' className='h-3 w-3 shrink-0 accent-fill-theme-thick' aria-label={label}
        checked={checked} disabled={busy} onChange={() => selection.toggle(rowId)} />
      <span className='truncate'>{label}</span>
    </label>
  );
}
