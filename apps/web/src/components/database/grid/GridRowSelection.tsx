import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useDatabaseContext, useReadOnly } from '@/application/database-yjs';
import { useTrashAwareDeleteRowsDispatch } from '@/application/database-yjs/dispatch';
import { ConfirmModal } from '@/components/_shared/modal/ConfirmModal';
import { RenderRowType } from '@/components/database/components/grid/grid-row';
import { useGridContext } from '@/components/database/grid/useGridContext';
import { GridBulkFields } from '@/components/database/grid/GridBulkFields';

type Listener = () => void;

export function createRowSelection() {
  let selected = new Set<string>();
  const listeners = new Set<Listener>();
  const publish = () => listeners.forEach((listener) => listener());

  return {
    has: (id: string) => selected.has(id),
    count: () => selected.size,
    ids: () => Array.from(selected),
    select: (ids: string[]) => {
      const next = new Set([...selected, ...ids]);

      if (next.size === selected.size) return;
      selected = next;
      publish();
    },
    remove: (ids: string[]) => {
      const next = new Set(selected);

      ids.forEach((id) => next.delete(id));
      if (next.size === selected.size) return;
      selected = next;
      publish();
    },
    toggle: (id: string) => {
      selected = new Set(selected);
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      publish();
    },
    clear: () => {
      if (!selected.size) return;
      selected = new Set();
      publish();
    },
    retain: (ids: Set<string>) => {
      const next = new Set([...selected].filter((id) => ids.has(id)));

      if (next.size === selected.size) return;
      selected = next;
      publish();
    },
    subscribe: (listener: Listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export const GridRowSelectionContext = createContext<ReturnType<typeof createRowSelection> | null>(null);
const subscribeEmpty = () => () => undefined;

export function GridRowCheckbox({ rowId }: { rowId: string }) {
  const selection = useContext(GridRowSelectionContext);
  const { t } = useTranslation();
  const read = useCallback(() => selection?.has(rowId) ?? false, [rowId, selection]);
  const checked = useSyncExternalStore(selection?.subscribe ?? subscribeEmpty, read, read);

  if (!selection) return null;
  return (
    <input
      type='checkbox'
      data-testid={`grid-row-select-${rowId}`}
      aria-label={t('grid.rowSelection.selectRow')}
      checked={checked}
      onClick={(event) => event.stopPropagation()}
      onChange={() => selection.toggle(rowId)}
      className='h-4 w-4 shrink-0 cursor-pointer accent-fill-theme-thick'
    />
  );
}

export function GridSelectionSummary() {
  const selection = useContext(GridRowSelectionContext);
  const { t } = useTranslation();
  const { rows } = useGridContext();
  const { canWrite, dataSource } = useDatabaseContext();
  const readOnly = useReadOnly() || canWrite === false || dataSource?.type === 'history';
  const deleteRows = useTrashAwareDeleteRowsDispatch();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState(false);
  const count = useSyncExternalStore(selection?.subscribe ?? subscribeEmpty, selection?.count ?? (() => 0));
  const label = useMemo(() => t('grid.rowSelection.count', { count }), [count, t]);
  const visibleIds = useMemo(() => Array.from(new Set(rows.flatMap((row) => row.type === RenderRowType.Row && row.rowId ? [row.rowId] : []))), [rows]);

  useEffect(() => {
    if (!count || readOnly) {
      setConfirmOpen(false);
      setEditing(false);
    }
  }, [count, readOnly]);

  const handleDelete = async () => {
    if (!selection || readOnly || deleting || editing) return;
    const ids = selection.ids();

    if (!ids.length) return;
    setDeleting(true);
    try {
      await deleteRows(ids);
      selection.remove(ids);
      setConfirmOpen(false);
    } catch {
      toast.error(t('grid.rowSelection.deleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  if (!selection || !count) return null;
  return (
    <>
      <div className='mx-4 my-1 flex min-w-0 items-center gap-2 overflow-x-auto rounded-lg border border-border-primary bg-surface-container-layer-00 px-2 py-1 text-sm text-text-secondary'>
        <span role='status' className='shrink-0 text-text-action'>{label}</span>
        {!readOnly && <GridBulkFields ids={selection.ids} disabled={deleting || editing} onBusyChange={setEditing} />}
        <button type='button' className='shrink-0 whitespace-nowrap text-text-action' disabled={editing || deleting} onClick={() => selection.select(visibleIds)}>{t('grid.rowSelection.selectVisible')}</button>
        <button type='button' className='shrink-0 whitespace-nowrap text-text-action' disabled={editing || deleting} onClick={selection.clear}>{t('grid.rowSelection.clear')}</button>
        {!readOnly && <button type='button' className='shrink-0 whitespace-nowrap text-text-error' disabled={editing || deleting} onClick={() => setConfirmOpen(true)}>{t('grid.rowSelection.delete')}</button>}
      </div>
      {confirmOpen && !readOnly && <ConfirmModal open onClose={() => { if (!deleting) setConfirmOpen(false); }} onConfirm={() => void handleDelete()}
        title={t('grid.rowSelection.delete')} description={t('grid.rowSelection.deleteConfirm', { count })} loading={deleting}
        confirmTestId='grid-selection-confirm-delete' />}
    </>
  );
}
