import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

type Listener = () => void;

export function createRowSelection() {
  let selected = new Set<string>();
  const listeners = new Set<Listener>();
  const publish = () => listeners.forEach((listener) => listener());

  return {
    has: (id: string) => selected.has(id),
    count: () => selected.size,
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
  const count = useSyncExternalStore(selection?.subscribe ?? subscribeEmpty, selection?.count ?? (() => 0));
  const label = useMemo(() => t('grid.rowSelection.count', { count }), [count, t]);

  if (!selection || !count) return null;
  return (
    <div role='status' className='flex items-center gap-2 px-4 py-1 text-sm text-text-secondary'>
      <span>{label}</span>
      <button type='button' className='text-text-action' onClick={selection.clear}>{t('grid.rowSelection.clear')}</button>
    </div>
  );
}
