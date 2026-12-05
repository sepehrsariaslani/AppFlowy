import { createContext, useCallback, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { DatabaseBulkToolbar, type DatabaseRowSelection, useDatabaseBulkSelection } from '../grid/DatabaseBulkSelection';

export const useCalendarBulkSelection = useDatabaseBulkSelection;

export const CalendarBulkSelectionContext = createContext<{
  selection: DatabaseRowSelection;
  busy: boolean;
  rowIds: ReadonlySet<string>;
} | null>(null);

export function CalendarBulkToolbar(props: {
  canSelect: boolean;
  mode: ReturnType<typeof useCalendarBulkSelection>;
}) {
  return <DatabaseBulkToolbar {...props} testId='calendar-bulk-toolbar' />;
}

export function CalendarSelectionCard({ rowId, title, selection, busy }: {
  rowId: string; title: string; selection: DatabaseRowSelection; busy: boolean;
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
