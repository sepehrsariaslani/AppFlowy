import { Database, List as ListIcon, Search, Table2, X } from 'lucide-react';
import { useCallback, useId, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { DatabaseContext, type DatabaseContextState } from '@/application/database-yjs/context';
import { DEFAULT_LIST_VIEW_SETTINGS } from '@/application/database-yjs/list-view-settings';
import type { View } from '@/application/types';
import PageIcon from '@/components/_shared/view-icon/PageIcon';
import { normalizeTitleSearch } from '@/components/app/search/title-search';
import { Grid } from '@/components/database/grid';
import { GridGroupingProvider } from '@/components/database/grid/GridGroupingContext';
import { List } from '@/components/database/list/List';
import { ListGroupingProvider } from '@/components/database/list/ListGroupingContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toIntlLocale } from '@/i18n/intl-locale';

import { readLibraryDetails, type LibraryDatabase } from './databaseLibrary';
import { createLibraryRenderData } from './library-render-data';

export type LibraryItem = LibraryDatabase & { view: View };
type Column = 'name' | 'owner' | 'status' | 'description' | 'lastEdited';
type Sort = { column: Column; direction: 'ascending' | 'descending' };
type Mode = 'grid' | 'list';
type CatalogLabel = Column | 'title' | 'viewMode' | 'gridView' | 'listView' | 'search' |
  'noResults' | 'empty' | 'clearSearch' | 'details';

const columns: { key: Column; width: number }[] = [
  { key: 'name', width: 340 },
  { key: 'owner', width: 150 },
  { key: 'status', width: 140 },
  { key: 'description', width: 230 },
  { key: 'lastEdited', width: 160 },
];

const listSettings = { ...DEFAULT_LIST_VIEW_SETTINGS, cardPreview: 'none' as const, settingsEditable: false };

function editedTime(view: View): number | undefined {
  if (!view.last_edited_time) return undefined;

  const time = new Date(view.last_edited_time).getTime();

  return Number.isNaN(time) ? undefined : time;
}

function columnValue(item: LibraryItem, key: Column): string | number | undefined {
  if (key === 'name') return item.view.name || undefined;
  if (key === 'lastEdited') return editedTime(item.view);

  return readLibraryDetails(item.view)?.[key] || undefined;
}

export function filterAndSortLibrary(items: LibraryItem[], query: string, sort: Sort | null, locale: string) {
  const needle = normalizeTitleSearch(query);
  const filtered = items.filter((item) => {
    if (!needle) return true;

    const details = readLibraryDetails(item.view);

    return [item.view.name, details?.owner, details?.status, details?.description,
      ...(details?.properties.flatMap((property) => [property.name, property.value]) ?? [])]
      .some((value) => value && normalizeTitleSearch(value).includes(needle));
  });

  if (!sort) return filtered;

  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });

  return filtered.sort((a, b) => {
    const left = columnValue(a, sort.column);
    const right = columnValue(b, sort.column);

    if (left === undefined || right === undefined) return left === right ? 0 : left === undefined ? 1 : -1;
    const comparison = typeof left === 'number' && typeof right === 'number'
      ? left - right : collator.compare(String(left), String(right));

    return sort.direction === 'ascending' ? comparison : -comparison;
  });
}

function displayValue(item: LibraryItem, key: Column, formatter: Intl.DateTimeFormat): string | undefined {
  const value = columnValue(item, key);

  if (key === 'lastEdited') return typeof value === 'number' ? formatter.format(value) : undefined;

  return typeof value === 'string' ? value : undefined;
}

export function LibraryCatalog({ items, query, onQueryChange, onOpen, renderDetails }: {
  items: LibraryItem[];
  query: string;
  onQueryChange: (value: string) => void;
  onOpen: (viewId: string) => void;
  renderDetails: (item: LibraryItem) => ReactNode;
}) {
  const { t: translate, i18n } = useTranslation();
  const t = translate as unknown as (key: `databaseLibrary.${CatalogLabel}` | 'menuAppHeader.defaultNewPageName') => string;
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language);
  const [mode, setMode] = useState<Mode>('grid');
  const [sort, setSort] = useState<Sort | null>(null);
  const formatter = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }), [locale]);
  const visible = useMemo(() => filterAndSortLibrary(items, query, sort, locale), [items, query, sort, locale]);

  const projectionId = useId();
  const labels = useMemo(() => columns.map(({ key, width }) => ({
    id: key, label: t(`databaseLibrary.${key}`), width,
  })), [t]);
  const projection = useMemo(() => createLibraryRenderData(`library-${projectionId}`, mode, labels,
    visible.map((item) => ({
      id: item.viewId,
      values: Object.fromEntries(columns.map(({ key }) => [
        key, key === 'name' ? item.view.name || t('menuAppHeader.defaultNewPageName') : displayValue(item, key, formatter) || '',
      ])),
    }))), [projectionId, mode, labels, visible, formatter, t]);
  const byId = useMemo(() => new Map(visible.map((item) => [item.viewId, item])), [visible]);
  const changeSort = useCallback((fieldId: string) => {
    const column = columns.find(({ key }) => key === fieldId)?.key;

    if (!column) return;

    setSort((previous) => ({
      column,
      direction: previous?.column === column && previous.direction === 'ascending' ? 'descending' : 'ascending',
    }));
  }, []);
  const navigateToRow = useCallback((rowId: string) => {
    const item = byId.get(rowId);

    if (item) onOpen(item.viewId);

  }, [byId, onOpen]);
  const context = useMemo<DatabaseContextState>(() => ({
    ...projection,
    readOnly: true,
    canWrite: false,
    canComment: false,
    canShare: false,
    databasePageId: projection.viewId,
    activeViewId: projection.viewId,
    workspaceId: '',
    blobPrefetchComplete: true,
    seedsReady: true,
    navigateToRow,
    readOnlyPresentation: {
      label: t('databaseLibrary.title'),
      onSortField: changeSort,
      sort: sort ? { fieldId: sort.column, direction: sort.direction } : undefined,
      listSettings,
      renderRowIcon: (rowId) => {
        const item = byId.get(rowId);

        return item ? <PageIcon view={item.view} className='me-2 flex size-5 shrink-0 items-center justify-center' iconSize={20} /> : null;
      },
      renderRowActions: (rowId) => {
        const item = byId.get(rowId);

        return item ? renderDetails(item) : null;
      },
    },
  }), [projection, navigateToRow, t, changeSort, sort, byId, renderDetails]);

  return <>
    <div className='flex flex-wrap items-center justify-between gap-3'>
      <div className='relative w-full max-w-[280px] max-sm:max-w-none'>
        <Search aria-hidden className='pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-icon-secondary' />
        <Input size='md' type='search' aria-label={t('databaseLibrary.search')} placeholder={t('databaseLibrary.search')}
          value={query} onChange={(event) => onQueryChange(event.target.value)} className='w-full ps-9' />
      </div>
      <div role='group' aria-label={t('databaseLibrary.viewMode')} className='flex items-center gap-1 rounded-400 border border-border-primary p-1'>
        {(['grid', 'list'] as const).map((value) => {
          const Icon = value === 'grid' ? Table2 : ListIcon;
          const label = t(value === 'grid' ? 'databaseLibrary.gridView' : 'databaseLibrary.listView');

          return <Button key={value} type='button' variant={mode === value ? 'outline' : 'ghost'} size='icon-lg'
            aria-label={label} title={label} aria-pressed={mode === value} onClick={() => setMode(value)}>
            <Icon aria-hidden className='size-4' />
          </Button>;
        })}
      </div>
    </div>

    {visible.length === 0 ? <div className='mt-6 flex min-h-44 flex-col items-center justify-center gap-3 rounded-400 border border-border-primary text-center'>
      {query.trim() ? <Search aria-hidden className='size-6 text-icon-secondary' /> : <Database aria-hidden className='size-6 text-icon-secondary' />}
      <p className='text-sm text-text-secondary'>{t(query.trim() ? 'databaseLibrary.noResults' : 'databaseLibrary.empty')}</p>
      {query.trim() && <Button variant='ghost' size='sm' onClick={() => onQueryChange('')}><X aria-hidden className='size-4' />{t('databaseLibrary.clearSearch')}</Button>}
    </div> : (
      <div className='mt-5 min-h-0 overflow-hidden rounded-400 border border-border-primary'>
        <DatabaseContext.Provider value={context}>
          {mode === 'grid'
            ? <GridGroupingProvider><Grid /></GridGroupingProvider>
            : <ListGroupingProvider><List /></ListGroupingProvider>}
        </DatabaseContext.Provider>
      </div>
    )}
  </>;
}
