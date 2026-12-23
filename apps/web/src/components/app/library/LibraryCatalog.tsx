import { ArrowDown, ArrowUp, ArrowUpDown, Database, List, Search, Table2, X } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { FieldType } from '@/application/database-yjs/database.type';
import type { View } from '@/application/types';
import PageIcon from '@/components/_shared/view-icon/PageIcon';
import { normalizeTitleSearch } from '@/components/app/search/title-search';
import { FieldTypeIcon } from '@/components/database/components/field/FieldTypeIcon';
import {
  DatabaseGridCellSurface,
  DatabaseGridHeaderSurface,
  DatabaseGridRowSurface,
  DatabaseGridValueSurface,
} from '@/components/database/components/grid/grid-surface/DatabaseGridSurface';
import { DatabaseListContentSurface, DatabaseListRowSurface } from '@/components/database/list/DatabaseListSurface';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toIntlLocale } from '@/i18n/intl-locale';
import { cn } from '@/lib/utils';

import { readLibraryDetails, type LibraryDatabase } from './databaseLibrary';

export type LibraryItem = LibraryDatabase & { view: View };
type Column = 'name' | 'owner' | 'status' | 'description' | 'lastEdited';
type Sort = { column: Column; direction: 'ascending' | 'descending' };
type Mode = 'grid' | 'list';
type CatalogLabel = Column | 'title' | 'viewMode' | 'gridView' | 'listView' | 'search' |
  'noResults' | 'empty' | 'clearSearch' | 'details';

const columns: { key: Column; type: FieldType; width: string }[] = [
  { key: 'name', type: FieldType.RichText, width: 'min-w-[210px] flex-1' },
  { key: 'owner', type: FieldType.Person, width: 'w-[120px] shrink-0' },
  { key: 'status', type: FieldType.SingleSelect, width: 'w-[115px] shrink-0' },
  { key: 'description', type: FieldType.RichText, width: 'w-[185px] shrink-0' },
  { key: 'lastEdited', type: FieldType.LastEditedTime, width: 'w-[150px] shrink-0' },
];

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

  function changeSort(column: Column) {
    setSort((previous) => ({
      column,
      direction: previous?.column === column && previous.direction === 'ascending' ? 'descending' : 'ascending',
    }));
  }

  function nameButton(item: LibraryItem) {
    return <button type='button' className='flex min-w-0 items-center gap-2 text-start font-medium text-text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'
      onClick={() => onOpen(item.viewId)}>
      <PageIcon view={item.view} className='flex size-5 shrink-0 items-center justify-center' />
      <span className='truncate'>{item.view.name || t('menuAppHeader.defaultNewPageName')}</span>
    </button>;
  }

  return <>
    <div className='flex flex-wrap items-center justify-between gap-3'>
      <div className='relative w-full max-w-[280px] max-sm:max-w-none'>
        <Search aria-hidden className='pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-icon-secondary' />
        <Input size='md' type='search' aria-label={t('databaseLibrary.search')} placeholder={t('databaseLibrary.search')}
          value={query} onChange={(event) => onQueryChange(event.target.value)} className='w-full ps-9' />
      </div>
      <div role='group' aria-label={t('databaseLibrary.viewMode')} className='flex items-center gap-1 rounded-400 border border-border-primary p-1'>
        {(['grid', 'list'] as const).map((value) => {
          const Icon = value === 'grid' ? Table2 : List;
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
    </div> : mode === 'grid' ? (
      <div className='mt-5 overflow-x-auto rounded-400 border border-border-primary'>
        <div role='table' aria-label={t('databaseLibrary.title')} className='min-w-[940px]'>
          <div role='row' className='flex min-h-10 bg-fill-content text-start'>
            {columns.map(({ key, type, width }, index) => {
              const active = sort?.column === key;
              const SortIcon = !active ? ArrowUpDown : sort.direction === 'ascending' ? ArrowUp : ArrowDown;
              return <DatabaseGridCellSurface key={key} role='columnheader' aria-sort={active ? sort.direction : 'none'}
                className={cn(width, index > 0 && 'border-border-primary [border-inline-start-width:1px]')}>
                <DatabaseGridHeaderSurface className='min-h-10'>
                  <button type='button' className='flex min-w-0 items-center gap-2 text-start focus-visible:outline focus-visible:outline-2'
                    onClick={() => changeSort(key)}>
                    <FieldTypeIcon type={type} className='size-4 shrink-0 text-icon-secondary' />
                    <span className='truncate'>{t(`databaseLibrary.${key}`)}</span>
                    <SortIcon aria-hidden className={cn('size-3 shrink-0', !active && 'opacity-50')} />
                  </button>
                </DatabaseGridHeaderSurface>
              </DatabaseGridCellSurface>;
            })}
            <DatabaseGridCellSurface role='columnheader' className='w-[155px] shrink-0 border-border-primary [border-inline-start-width:1px]'>
              <DatabaseGridHeaderSurface className='min-h-10'>{t('databaseLibrary.details')}</DatabaseGridHeaderSurface>
            </DatabaseGridCellSurface>
          </div>
          {visible.map((item) => <DatabaseGridRowSurface key={item.databaseId} role='row' className='border-t border-border-primary hover:bg-fill-content-hover'>
            {columns.map(({ key, width }, index) => <DatabaseGridCellSurface key={key} role='cell'
              className={cn(width, index > 0 && 'border-border-primary [border-inline-start-width:1px]')}>
              <DatabaseGridValueSurface className='min-h-[40px] items-center py-1 text-text-primary'>
                {key === 'name' ? nameButton(item) : <span className={cn('truncate', !displayValue(item, key, formatter) && 'text-text-tertiary')}>
                  {displayValue(item, key, formatter) || '—'}
                </span>}
              </DatabaseGridValueSurface>
            </DatabaseGridCellSurface>)}
            <DatabaseGridCellSurface role='cell' className='w-[155px] shrink-0 border-border-primary [border-inline-start-width:1px]'>
              <DatabaseGridValueSurface className='min-h-[40px] items-center py-1'>
                {renderDetails(item)}
              </DatabaseGridValueSurface>
            </DatabaseGridCellSurface>
          </DatabaseGridRowSurface>)}
        </div>
      </div>
    ) : (
      <div role='list' aria-label={t('databaseLibrary.title')} className='mt-5 flex flex-col gap-1'>
        {visible.map((item) => <DatabaseListRowSurface key={item.databaseId} role='listitem'>
          <DatabaseListContentSurface stacked comfortable className='cursor-auto gap-1'>
            {nameButton(item)}
            <div className='flex flex-wrap gap-x-4 gap-y-1 ps-7 text-xs text-text-secondary'>
              {columns.slice(1).map(({ key }) => {
                const value = displayValue(item, key, formatter);
                return value ? <span key={key}><span className='text-text-tertiary'>{t(`databaseLibrary.${key}`)} </span>{value}</span> : null;
              })}
            </div>
          </DatabaseListContentSurface>
          {renderDetails(item)}
        </DatabaseListRowSurface>)}
      </div>
    )}
  </>;
}
