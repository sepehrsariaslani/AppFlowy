import { Database, List as ListIcon, Search, Table2, X } from 'lucide-react';
import { useCallback, useId, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { DatabaseContext, type DatabaseContextState } from '@/application/database-yjs/context';
import { FieldType } from '@/application/database-yjs/database.type';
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
import { LibraryCatalogCell } from './LibraryCatalogCell';

import type { NativeLibraryDatabaseDetails, NativeLibraryProperty } from './native-database-library';

export type LibraryItem = LibraryDatabase & { view: View };
type Column = { id: string; label: string; width: number; fieldType?: FieldType;
  property?: Pick<NativeLibraryProperty, 'id' | 'name' | 'fieldType'> };
type Sort = { column: string; direction: 'ascending' | 'descending' };
type Mode = 'grid' | 'list';
type CatalogLabel = 'name' | 'owner' | 'status' | 'description' | 'lastEdited' | 'title' | 'viewMode' |
  'gridView' | 'listView' | 'search' | 'noResults' | 'empty' | 'clearSearch' | 'details' |
  'editProperty' | 'invalidPropertyValue' | 'propertySaveError' | 'yes' | 'no';

const legacyColumns: { key: 'owner' | 'status' | 'description' | 'lastEdited'; width: number }[] = [
  { key: 'owner', width: 150 },
  { key: 'status', width: 140 },
  { key: 'description', width: 230 },
  { key: 'lastEdited', width: 160 },
];
const emptyDetails = new Map<string, NativeLibraryDatabaseDetails>();
const listSettings = { ...DEFAULT_LIST_VIEW_SETTINGS, cardPreview: 'none' as const, settingsEditable: false };

function editedTime(view: View): number | undefined {
  if (!view.last_edited_time) return undefined;
  const time = new Date(view.last_edited_time).getTime();

  return Number.isNaN(time) ? undefined : time;
}

function propertyValue(item: LibraryItem, propertyId: string, detailsByDatabaseId: ReadonlyMap<string, NativeLibraryDatabaseDetails>) {
  return detailsByDatabaseId.get(item.databaseId)?.properties.find((property) => property.id === propertyId)?.value;
}

function valueForColumn(item: LibraryItem, columnId: string, detailsByDatabaseId: ReadonlyMap<string, NativeLibraryDatabaseDetails>) {
  if (columnId === 'name') return item.view.name || undefined;
  if (columnId.startsWith('property:')) {
    const value = propertyValue(item, columnId.slice('property:'.length), detailsByDatabaseId);
    const property = detailsByDatabaseId.get(item.databaseId)?.properties.find((itemProperty) => itemProperty.id === columnId.slice('property:'.length));

    if (value === null || value === undefined || value === '') return undefined;
    if (typeof value === 'boolean' || typeof value === 'number') return value;
    if (property && /date|time/i.test(property.fieldType)) {
      const dateValue = typeof value === 'object' && value !== null ? (value as { start?: unknown }).start : value;
      const timestamp = typeof dateValue === 'string' || typeof dateValue === 'number' ? new Date(dateValue).getTime() : NaN;

      return Number.isNaN(timestamp) ? undefined : timestamp;
    }

    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return value.map((part) => String(part)).join('، ');
    if (typeof value === 'object') {
      const record = value as Record<string, unknown>;

      for (const key of ['name', 'text', 'value', 'url']) if (typeof record[key] === 'string') return record[key] as string;
      return JSON.stringify(value);
    }

    return undefined;
  }

  const details = readLibraryDetails(item.view);

  if (columnId === 'lastEdited') return editedTime(item.view);
  if (columnId === 'owner' || columnId === 'status' || columnId === 'description') return details?.[columnId] || undefined;
  return undefined;
}

function displayPropertyValue(property: NativeLibraryProperty | undefined, locale: string, yes: string, no: string): string {
  if (!property) return '';
  const value = property.value;

  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'boolean') return value ? yes : no;
  if (/date|time/i.test(property.fieldType)) {
    const dateValue = typeof value === 'object' && value !== null ? (value as { start?: unknown }).start : value;

    if (typeof dateValue === 'string' || typeof dateValue === 'number') {
      const date = new Date(dateValue);

      if (Number.isFinite(date.getTime())) {
        return new Intl.DateTimeFormat(locale.startsWith('fa') ? 'fa-IR-u-ca-persian' : locale, { dateStyle: 'medium' }).format(date);
      }
    }
  }

  if (Array.isArray(value)) return value.map((part) => String(part)).join('، ');
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;

    for (const key of ['name', 'text', 'value', 'url']) if (typeof record[key] === 'string') return record[key] as string;
    return JSON.stringify(value);
  }

  return String(value);
}

function renderFieldType(type: string): FieldType {
  switch (type.toLowerCase().replace(/[^a-z]/g, '')) {
    case 'number': return FieldType.Number;
    case 'date':
    case 'datetime': return FieldType.DateTime;
    case 'checkbox': return FieldType.Checkbox;
    case 'singleselect':
    case 'select': return FieldType.SingleSelect;
    case 'multiselect': return FieldType.MultiSelect;
    case 'url': return FieldType.URL;
    case 'person': return FieldType.Person;
    case 'lasteditedtime': return FieldType.LastEditedTime;
    case 'createdtime': return FieldType.CreatedTime;
    case 'createdby': return FieldType.CreatedBy;
    case 'lasteditedby': return FieldType.LastEditedBy;
    default: return FieldType.RichText;
  }
}

function buildColumns(detailsByDatabaseId: ReadonlyMap<string, NativeLibraryDatabaseDetails>, label: string, t: (key: `databaseLibrary.${CatalogLabel}`) => string) {
  const properties = new Map<string, NativeLibraryProperty>();

  for (const details of detailsByDatabaseId.values()) {
    for (const property of details.properties) if (!properties.has(property.id)) properties.set(property.id, property);
  }

  if (properties.size > 0) {
    return [
      { id: 'name', label, width: 340 },
      ...[...properties.values()].map((property) => ({
        id: `property:${property.id}`, label: property.name, width: 170, fieldType: renderFieldType(property.fieldType),
        property: { id: property.id, name: property.name, fieldType: property.fieldType },
      })),
    ] satisfies Column[];
  }

  return [
    { id: 'name', label, width: 340 },
    ...legacyColumns.map(({ key, width }) => ({ id: key, label: t(`databaseLibrary.${key}`), width })),
  ] satisfies Column[];
}

export function filterAndSortLibrary(
  items: LibraryItem[], query: string, sort: Sort | null, locale: string,
  detailsByDatabaseId: ReadonlyMap<string, NativeLibraryDatabaseDetails> = emptyDetails
) {
  const needle = normalizeTitleSearch(query);
  const filtered = items.filter((item) => {
    if (!needle) return true;
    const details = readLibraryDetails(item.view);
    const native = detailsByDatabaseId.get(item.databaseId);

    return [item.view.name, details?.owner, details?.status, details?.description,
      ...(details?.properties.flatMap((property) => [property.name, property.value]) ?? []),
      ...(native?.properties.flatMap((property) => [property.name, displayPropertyValue(property, locale, '', '')]) ?? [])]
      .some((value) => value && normalizeTitleSearch(value).includes(needle));
  });

  if (!sort) return filtered;
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });

  return filtered.sort((a, b) => {
    const left = valueForColumn(a, sort.column, detailsByDatabaseId);
    const right = valueForColumn(b, sort.column, detailsByDatabaseId);

    if (left === undefined || right === undefined) return left === right ? 0 : left === undefined ? 1 : -1;
    const comparison = typeof left === 'number' && typeof right === 'number'
      ? left - right : collator.compare(String(left), String(right));

    return sort.direction === 'ascending' ? comparison : -comparison;
  });
}

function displayColumnValue(item: LibraryItem, column: Column, formatter: Intl.DateTimeFormat,
  detailsByDatabaseId: ReadonlyMap<string, NativeLibraryDatabaseDetails>, locale: string, yes: string, no: string) {
  if (column.id.startsWith('property:')) {
    return displayPropertyValue(propertyValue(item, column.id.slice('property:'.length), detailsByDatabaseId) === undefined
      ? undefined
      : detailsByDatabaseId.get(item.databaseId)?.properties.find((property) => property.id === column.id.slice('property:'.length)),
    locale, yes, no);
  }

  const value = valueForColumn(item, column.id, detailsByDatabaseId);

  if (column.id === 'lastEdited') return typeof value === 'number' ? formatter.format(value) : '';
  return typeof value === 'string' ? value : '';
}

export function LibraryCatalog({ items, query, onQueryChange, onOpen, renderDetails,
  nativeDetailsByDatabaseId = emptyDetails, onPropertyUpdate }: {
  items: LibraryItem[];
  query: string;
  onQueryChange: (value: string) => void;
  onOpen: (viewId: string) => void;
  renderDetails: (item: LibraryItem) => ReactNode;
  nativeDetailsByDatabaseId?: ReadonlyMap<string, NativeLibraryDatabaseDetails>;
  onPropertyUpdate?: (databaseId: string, property: NativeLibraryProperty, value: string | number | boolean, rowRevision: string) => Promise<void>;
}) {
  const { t: translate, i18n } = useTranslation();
  const t = translate as unknown as (key: `databaseLibrary.${CatalogLabel}` | 'menuAppHeader.defaultNewPageName') => string;
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language);
  const [mode, setMode] = useState<Mode>('grid');
  const [sort, setSort] = useState<Sort | null>(null);
  const formatter = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }), [locale]);
  const columns = useMemo(() => buildColumns(nativeDetailsByDatabaseId, t('databaseLibrary.name'),
    (key) => t(key)), [nativeDetailsByDatabaseId, t]);
  const visible = useMemo(() => filterAndSortLibrary(items, query, sort, locale, nativeDetailsByDatabaseId),
    [items, query, sort, locale, nativeDetailsByDatabaseId]);

  const projectionId = useId();
  const labels = useMemo(() => columns.map(({ id, label, width, fieldType }) => ({ id, label, width, fieldType })), [columns]);
  const projection = useMemo(() => createLibraryRenderData(`library-${projectionId}`, mode, labels,
    visible.map((item) => ({
      id: item.viewId,
      values: Object.fromEntries(columns.map((column) => [column.id,
        column.id === 'name' ? item.view.name || t('menuAppHeader.defaultNewPageName')
          : displayColumnValue(item, column, formatter, nativeDetailsByDatabaseId, locale,
            t('databaseLibrary.yes'), t('databaseLibrary.no'))])),
    }))), [projectionId, mode, labels, visible, columns, formatter, nativeDetailsByDatabaseId, locale, t]);
  const byId = useMemo(() => new Map(visible.map((item) => [item.viewId, item])), [visible]);
  const changeSort = useCallback((fieldId: string) => {
    if (!columns.some(({ id }) => id === fieldId)) return;
    setSort((previous) => ({
      column: fieldId,
      direction: previous?.column === fieldId && previous.direction === 'ascending' ? 'descending' : 'ascending',
    }));
  }, [columns]);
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
      renderCell: (rowId, fieldId) => {
        const item = byId.get(rowId);
        const propertyId = fieldId.startsWith('property:') ? fieldId.slice('property:'.length) : '';
        const details = item && nativeDetailsByDatabaseId.get(item.databaseId);
        const property = details?.properties.find((candidate) => candidate.id === propertyId);

        if (!item || !details || !property || !onPropertyUpdate) return undefined;
        return <LibraryCatalogCell databaseId={item.databaseId} databaseName={item.view.name ?? ''} property={property}
          canEdit={details.canEdit} rowRevision={details.rowRevision} locale={locale} onSave={onPropertyUpdate} />;
      },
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
  }), [projection, navigateToRow, t, changeSort, sort, byId, renderDetails, nativeDetailsByDatabaseId, onPropertyUpdate, locale]);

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
