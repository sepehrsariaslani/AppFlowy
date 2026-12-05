import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { GridBulkFields } from '@/components/database/grid/GridBulkFields';
import { GRID_BULK_EDIT_MAX_ROWS } from '@/components/database/grid/grid-bulk-limits';
import { createRowSelection } from '@/components/database/grid/row-selection-store';

export type DatabaseRowSelection = ReturnType<typeof createRowSelection>;

export function useDatabaseBulkSelection({ canSelect, rowIds, scope }: {
  canSelect: boolean;
  rowIds: ReadonlySet<string>;
  scope: unknown;
}) {
  // An active mode and its selection belong to one mounted database view.
  const selection = useMemo(() => {
    void scope;
    return createRowSelection();
  }, [scope]);
  const [activeSelection, setActiveSelection] = useState<DatabaseRowSelection | null>(null);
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

export function DatabaseBulkToolbar({ canSelect, mode, testId, startDisabled }: {
  canSelect: boolean;
  testId?: string;
  startDisabled?: boolean;
  mode: ReturnType<typeof useDatabaseBulkSelection>;
}) {
  const { t } = useTranslation();
  const count = useSyncExternalStore(mode.selection.subscribe, mode.selection.count);

  if (!canSelect) return null;
  return (
    <div className='mx-4 my-1 flex flex-wrap items-center gap-2 text-sm' data-testid={testId}>
      {!mode.active ? (
        <button type='button' className='rounded px-2 py-1 text-text-action hover:bg-fill-content-hover' disabled={mode.busy || startDisabled} onClick={mode.start}>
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
