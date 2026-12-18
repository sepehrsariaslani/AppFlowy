import CircularProgress from '@mui/material/CircularProgress';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import * as Y from 'yjs';

import {
  type DatabaseContextState,
  FieldType,
  getPrimaryFieldId,
  useDatabaseContextOptional,
  useDatabaseIdFromField,
} from '@/application/database-yjs';
import type { RelationCell, RelationCellData } from '@/application/database-yjs/cell.type';
import { decodeCellForSort, decodeCellToText } from '@/application/database-yjs/decode';
import { arithmeticSum } from '@/application/database-yjs/fields/number/finite-aggregates';
import { parseSelectOptionTypeOptions } from '@/application/database-yjs/fields/select-option/parse';
import { parseCheckboxValue } from '@/application/database-yjs/fields/text/utils';
import { normalizeDatabaseSearchText } from '@/application/database-yjs/search-normalization';
import { useDatabaseDependencyRestoreRevision } from '@/application/database-yjs/restore-dependencies';
import { isRelatedSubtableIndependent, readRelatedSubtable, scopedSubtableRows } from '@/application/database-yjs/related-subtables';
import { moveIndependentSubtableRow, type SubtableMoveDirection } from '@/application/database-yjs/relation/move-subtable-row';
import { orderSubtableRowIds } from '@/application/database-yjs/relation/row-orders';
import { waitForDatabaseRowHydration } from '@/application/database-yjs/row.hydration';
import {
  parseRelatedSubtableViewSettings,
  readRelatedSubtableViewSettings,
  serializeRelatedSubtableViewSettings,
  writeRelatedSubtableViewSettings,
  type RelatedSubtableViewSettings,
} from '@/application/database-yjs/related-subtable-view-settings';
import { runDatabaseAction } from '@/application/database-yjs/history';
import { getRowKey } from '@/application/database-yjs/row_meta';
import { subscribeSharedYjsDeep } from '@/application/database-yjs/shared-yjs-observer';
import { captureTokenSession, isTokenSessionCurrent } from '@/application/session/token';
import {
  AccessLevel,
  type YDatabase,
  type YDatabaseCell,
  type YDatabaseField,
  type YDatabaseRow,
  type YDatabaseView,
  type YDoc,
  YjsDatabaseKey,
  YjsEditorKey,
} from '@/application/types';
import { notify } from '@/components/_shared/notify';
import { parseSearchDay } from '@/components/app/search/search-calendar';
import { RelationPrimaryValue } from '@/components/database/components/cell/relation/RelationPrimaryValue';
import RelatedSubtableGrid from '@/components/database/components/cell/relation/RelatedSubtableGrid';
import { getLiveDatabaseRowIds } from '@/components/database/components/cell/relation/relationRowOrders';
import { getRelatedSubtableColumns } from './related-subtable-columns';
import { Input } from '@/components/ui/input';
import { useAppLocale } from '@/i18n/useAppLocale';
import { cn } from '@/lib/utils';
import { usesPersianCalendar } from '@/utils/time';

const rowDocSearchIdentities = new WeakMap<YDoc, symbol>();

type SortDirection = 'ascending' | 'descending';
type SubtableSort = { id: string; direction: SortDirection };
type NumericRange = { id: string; minimum: number | null; maximum: number | null; emptyOnly: boolean };
const emptyRangeDraft = { id: '', minimum: '', maximum: '', emptyOnly: false };
type DatePresence = 'recorded' | 'missing' | 'invalid' | 'between';
const emptyDateRange = { from: '', to: '' };

function parseSubtableDateBounds(input: typeof emptyDateRange, persian: boolean) {
  const from = input.from.trim();
  const to = input.to.trim();
  if (!from && !to) return;
  const calendar = persian ? 'persian' : 'gregory';
  const first = from ? parseSearchDay(from, calendar) : undefined;
  const last = to ? parseSearchDay(to, calendar) : undefined;
  if ((from && !first) || (to && !last) || (first && last && first.getTime() > last.getTime())) return;
  // Advance by a calendar day, not 24 hours, to cover local daylight transitions.
  if (last) last.setDate(last.getDate() + 1);
  return { from, to, start: first?.getTime() ?? null, end: last?.getTime() ?? null, persian };
}
const datePresenceLabels = {
  recorded: 'relatedSubtables.dateRecorded',
  missing: 'relatedSubtables.dateMissing',
  invalid: 'relatedSubtables.dateInvalid',
  between: 'relatedSubtables.dateBetween',
} as const;
type CheckboxState = 'checked' | 'unchecked' | 'unknown';
const checkboxLabels = {
  checked: 'relatedSubtables.checkboxChecked',
  unchecked: 'relatedSubtables.checkboxUnchecked',
  unknown: 'relatedSubtables.checkboxUnknown',
} as const;

function readSubtableCheckbox(cell?: YDatabaseCell): CheckboxState {
  if (!cell || Number(cell.get(YjsDatabaseKey.field_type)) !== FieldType.Checkbox) return 'unknown';
  const value = cell.get(YjsDatabaseKey.data);
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') return 'unknown';
  if (parseCheckboxValue(value)) return 'checked';
  const normalized = String(value).trim().toLowerCase();
  return ['false', 'no', '0', 'unchecked', 'off', '[ ]'].includes(normalized) ? 'unchecked' : 'unknown';
}

function parseRangeLimit(input: string): number | null {
  const normalized = normalizeDatabaseSearchText(input.trim()).replace(/٫/g, '.').replace(/−/g, '-');
  if (!normalized) return null;
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/u.test(normalized)) return NaN;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : NaN;
}
const sortableTypes = new Set([FieldType.RichText, FieldType.Number, FieldType.DateTime, FieldType.SingleSelect]);

function readRegisteredOptions(field: YDatabaseField) {
  const valid = new Map<string, string>();
  const catalog = parseSelectOptionTypeOptions(field)?.options;
  if (Array.isArray(catalog)) {
    for (const option of catalog) {
      if (typeof option?.id === 'string' && option.id && typeof option.name === 'string' && !valid.has(option.id)) {
        valid.set(option.id, option.name);
      }
    }
  }
  return valid;
}

function readSubtableSortKey(
  cell: YDatabaseCell | undefined,
  field: YDatabaseField,
  type: number,
  ranks?: ReadonlyMap<string, number>,
) {
  if (!cell) return null;
  if (type === FieldType.SingleSelect) {
    if (Number(cell.get(YjsDatabaseKey.field_type)) !== type) return null;
    const id = cell.get(YjsDatabaseKey.data);
    return typeof id === 'string' && !id.includes(',') ? ranks?.get(id) ?? null : null;
  }
  const value = decodeCellForSort(cell, field);
  if (type === FieldType.DateTime) {
    // Match date rendering's time range without sorting localized labels.
    return typeof value === 'number' && Number.isSafeInteger(value) && Math.abs(value) <= 8_640_000_000_000 ? value : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return typeof value === 'string' && value.trim() ? normalizeDatabaseSearchText(value.trim()) : null;
}

function readDatePresence(cell: YDatabaseCell | undefined, field: YDatabaseField): DatePresence {
  if (!cell) return 'missing';
  if (Number(cell.get(YjsDatabaseKey.field_type)) !== FieldType.DateTime) return 'invalid';
  const stored = cell.get(YjsDatabaseKey.data);
  if (stored === undefined || stored === null || (typeof stored === 'string' && !stored.trim())) return 'missing';
  if (typeof stored === 'string' && !/^-?\d+$/u.test(stored.trim())) return 'invalid';
  return readSubtableSortKey(cell, field, FieldType.DateTime) === null ? 'invalid' : 'recorded';
}

function relatedRowCells(rowDoc?: YDoc) {
  const row = rowDoc?.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database_row) as YDatabaseRow | undefined;
  return row?.get(YjsDatabaseKey.cells);
}

function getRowDocSearchIdentity(rowDoc: YDoc): symbol {
  let identity = rowDocSearchIdentities.get(rowDoc);

  if (!identity) {
    identity = Symbol('relation-row');
    rowDocSearchIdentities.set(rowDoc, identity);
  }

  return identity;
}

function isRowStructurallyHydrated(rowDoc: YDoc): boolean {
  const data = rowDoc.getMap(YjsEditorKey.data_section);
  const row = data.get(YjsEditorKey.database_row);

  return row instanceof Y.Map && row.get(YjsDatabaseKey.cells) instanceof Y.Map;
}

function RelationItemValue({
  field,
  fieldId,
  onTextChange,
  rowDoc,
  rowId,
}: {
  field?: YDatabaseField;
  fieldId?: string;
  onTextChange: (rowId: string, rowDoc: YDoc, text: string) => void;
  rowDoc: YDoc;
  rowId: string;
}) {
  const handleTextChange = useCallback((text: string) => onTextChange(rowId, rowDoc, text), [onTextChange, rowDoc, rowId]);

  return <RelationPrimaryValue field={field} fieldId={fieldId} onTextChange={handleTextChange} rowDoc={rowDoc} />;
}

interface RelationItemsProps {
  cell: RelationCell;
  fieldId: string;
  rowId?: string;
  onTextChange?: (text: string) => void;
  style?: CSSProperties;
  wrap: boolean;
  subtable?: boolean;
}

function RelationItemsForDatabase({
  style,
  cell,
  fieldId,
  rowId: sourceRowId,
  onTextChange,
  wrap,
  subtable,
  relatedDatabaseId,
}: RelationItemsProps & { relatedDatabaseId: string | undefined }) {
  const { t } = useTranslation();
  const context = useDatabaseContextOptional();
  const sourceDatabase = subtable
    ? context?.databaseDoc?.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase | undefined
    : undefined;
  const sourceField = sourceDatabase?.get(YjsDatabaseKey.fields)?.get(fieldId);
  const independent = Boolean(subtable && readRelatedSubtable(sourceField) === relatedDatabaseId &&
    isRelatedSubtableIndependent(sourceField));
  const restoreRevision = useDatabaseDependencyRestoreRevision(context?.dataSource?.type !== 'history');
  // databasePageId: The main database page ID in the folder structure
  const viewId = context?.databasePageId;

  const createRow = context?.createRow;
  const loadView = context?.loadView;
  const loadViewMeta = context?.loadViewMeta;
  const navigateToRow = context?.navigateToRow;
  const getViewIdFromDatabaseId = context?.getViewIdFromDatabaseId;

  const [noAccess, setNoAccess] = useState(false);
  const [rows, setRows] = useState<DatabaseContextState['rowMap'] | null>();
  const [relatedFieldId, setRelatedFieldId] = useState<string | undefined>();
  const [relatedViewId, setRelatedViewId] = useState<string | null>(null);
  const [relatedViewCanWrite, setRelatedViewCanWrite] = useState(false);

  const [databaseDoc, setDatabaseDoc] = useState<YDoc | null>(null);
  const targetDocRef = useRef<YDoc | null>(null);

  targetDocRef.current = databaseDoc;
  const [columns, setColumns] = useState<ReturnType<typeof getRelatedSubtableColumns>>([]);
  const [limit, setLimit] = useState(20);
  const [retryRows, setRetryRows] = useState(0);
  const [subtableQuery, setSubtableQuery] = useState('');
  const [subtableSort, setSubtableSort] = useState<SubtableSort | null>(null);
  const [showTotals, setShowTotals] = useState(false);
  const [savedViewSettings, setSavedViewSettings] = useState<RelatedSubtableViewSettings>({});
  const [viewSettingsReady, setViewSettingsReady] = useState(!subtable);
  const [viewSettingsEditable, setViewSettingsEditable] = useState(false);
  const [savingViewSettings, setSavingViewSettings] = useState(false);
  const [movingRow, setMovingRow] = useState(false);
  const movingRowRef = useRef(false);
  const [viewSettingsError, setViewSettingsError] = useState(false);
  const [rangeOpen, setRangeOpen] = useState(false);
  const rangeToggleRef = useRef<HTMLButtonElement>(null);
  const resultCountRef = useRef<HTMLParagraphElement>(null);
  const openingOriginal = useRef(false);
  const [rangeDraft, setRangeDraft] = useState(emptyRangeDraft);
  const [rangeInvalid, setRangeInvalid] = useState(false);
  const [range, setRange] = useState<NumericRange | null>(null);
  const [checkColumnId, setCheckColumnId] = useState('');
  const [checkState, setCheckState] = useState<CheckboxState | ''>('');
  const checkboxColumns = columns.filter(({ field }) => Number(field.get(YjsDatabaseKey.type)) === FieldType.Checkbox);
  const checkColumn = checkColumnId ? checkboxColumns.find(({ id }) => id === checkColumnId) : checkboxColumns[0];
  const [dateColumnId, setDateColumnId] = useState('');
  const [datePresence, setDatePresence] = useState<DatePresence | ''>('');
  const [dateRangeDraft, setDateRangeDraft] = useState(emptyDateRange);
  const [dateRangeError, setDateRangeError] = useState(false);
  const [dateBounds, setDateBounds] = useState<NonNullable<ReturnType<typeof parseSubtableDateBounds>> | null>(null);
  const dateColumns = columns.filter(({ field }) => Number(field.get(YjsDatabaseKey.type)) === FieldType.DateTime);
  const dateColumn = dateColumnId ? dateColumns.find(({ id }) => id === dateColumnId) : dateColumns[0];
  const [selectFieldId, setSelectFieldId] = useState('');
  const [selectOptionId, setSelectOptionId] = useState('');
  const selectColumns = columns.filter(({ field }) => {
    const type = Number(field.get(YjsDatabaseKey.type));
    return type === FieldType.SingleSelect || type === FieldType.MultiSelect;
  });
  const selectColumn = selectFieldId ? selectColumns.find(({ id }) => id === selectFieldId) : selectColumns[0];
  const numericColumns = columns.filter(({ field }) => Number(field.get(YjsDatabaseKey.type)) === FieldType.Number);
  const rangeColumn = range && numericColumns.find((column) => column.id === range.id);
  const locale = useAppLocale();
  const persianDates = usesPersianCalendar(locale);
  const activeDateBounds = datePresence === 'between' ? dateBounds : null;
  const hasDateFilter = Boolean(dateColumn && (datePresence === 'between' ? activeDateBounds : datePresence));
  const collator = useMemo(() => subtable
    ? new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })
    : null, [locale, subtable]);
  const sortColumn = subtableSort && columns.find(({ id, field }) =>
    id === subtableSort.id && sortableTypes.has(Number(field.get(YjsDatabaseKey.type))));
  const [, refreshSubtableProjection] = useState(0);
  const searchNeedle = subtable ? normalizeDatabaseSearchText(subtableQuery.trim()) : '';
  const searchActive = searchNeedle.length > 0;
  const viewProjectionActive = searchActive || Boolean(sortColumn) || Boolean(rangeColumn) || (Boolean(subtable) && (showTotals || checkboxColumns.length > 0 || hasDateFilter || selectColumns.length > 0));
  const [relatedField, setRelatedField] = useState<YDatabaseField | undefined>();
  // null means the target database has not exposed authoritative row_orders
  // yet. Once present, linked ids absent from this list are stale/deleted and
  // their empty row docs must not keep the cell in a loading state forever.
  const [liveRelatedRowIds, setLiveRelatedRowIds] = useState<string[] | null>(null);
  const docGuid = databaseDoc?.guid ?? null;
  const sourceViewId = context?.activeViewId || context?.databasePageId;
  const contextRef = useRef(context);
  contextRef.current = context;
  const savedSettingsRef = useRef(savedViewSettings);
  savedSettingsRef.current = savedViewSettings;

  useEffect(() => {
    if (!subtable) return;
    const sourceDatabase = context?.databaseDoc?.getMap(YjsEditorKey.data_section)
      .get(YjsEditorKey.database) as YDatabase | undefined;
    const sourceField = sourceDatabase?.get(YjsDatabaseKey.fields)?.get(fieldId);
    if (!context?.databaseDoc || !sourceViewId || readRelatedSubtable(sourceField) !== relatedDatabaseId) {
      setViewSettingsReady(true);
      setViewSettingsEditable(false);
      return;
    }

    setViewSettingsReady(!subtable);
    setSavedViewSettings({});
    setSubtableSort(null);
    setShowTotals(false);
    setRange(null);
    setRangeDraft(emptyRangeDraft);
    setRangeInvalid(false);
    setCheckColumnId('');
    setCheckState('');
    setDateColumnId('');
    setDatePresence('');
    setDateBounds(null);
    setDateRangeDraft(emptyDateRange);
    setDateRangeError(false);
    setSelectFieldId('');
    setSelectOptionId('');
    setViewSettingsError(false);
    const sourceRoot = context.databaseDoc.getMap(YjsEditorKey.data_section);
    const sourceView = sourceDatabase?.get(YjsDatabaseKey.views)?.get(sourceViewId);
    const readSettings = () => {
      const settings = readRelatedSubtable(sourceField) === relatedDatabaseId
        ? readRelatedSubtableViewSettings(sourceView, fieldId) : {};
      setSavedViewSettings(settings);
      setSubtableSort(settings.sort ?? null);
      setShowTotals(settings.showTotals === true);
      setRange(settings.range ?? null);
      setRangeDraft(settings.range ? {
        id: settings.range.id,
        minimum: settings.range.minimum === null ? '' : String(settings.range.minimum),
        maximum: settings.range.maximum === null ? '' : String(settings.range.maximum),
        emptyOnly: settings.range.emptyOnly,
      } : emptyRangeDraft);
      setCheckColumnId(settings.checkbox?.id ?? '');
      setCheckState(settings.checkbox?.state ?? '');
      setDateColumnId(settings.date?.id ?? '');
      setDatePresence(settings.date?.presence ?? '');
      setDateRangeDraft({ from: settings.date?.from ?? '', to: settings.date?.to ?? '' });
      setDateBounds(settings.date?.presence === 'between' && settings.date.start !== undefined && settings.date.end !== undefined
        ? {
          from: settings.date.from ?? '',
          to: settings.date.to ?? '',
          start: settings.date.start,
          end: settings.date.end,
          persian: settings.date.persian === true,
        }
        : null);
      setSelectFieldId(settings.select?.id ?? '');
      setSelectOptionId(settings.select?.optionId ?? '');
      setViewSettingsReady(true);
    };

    readSettings();
    if (!sourceView) return;
    const fieldSettings = sourceView.get(YjsDatabaseKey.field_settings);
    const cleanup = fieldSettings
      ? subscribeSharedYjsDeep(fieldSettings, readSettings)
      : subscribeSharedYjsDeep(sourceView, readSettings);
    return cleanup;
  }, [context?.databaseDoc, fieldId, relatedDatabaseId, sourceViewId, subtable]);

  useEffect(() => {
    setViewSettingsEditable(false);
    if (!subtable || !sourceViewId || !context || context.canWrite !== true || context.readOnly ||
        context.dataSource?.type === 'history' || context.isDashboardWidget || context.isDocumentBlock ||
        context.templateEditingRowId || !context.workspaceId || !context.loadViewMeta) return;

    let cancelled = false;
    void context.loadViewMeta(sourceViewId, undefined, { authoritative: true }).then((view) => {
      const current = contextRef.current;
      if (cancelled || !current || current.databaseDoc !== context.databaseDoc ||
          current.activeViewId !== context.activeViewId || current.databasePageId !== context.databasePageId ||
          current.workspaceId !== context.workspaceId || !view || view.view_id !== sourceViewId ||
          (view.workspace_id && view.workspace_id !== context.workspaceId) || view.is_locked ||
          (view.access_level !== undefined && view.access_level < AccessLevel.ReadAndWrite)) return;
      setViewSettingsEditable(true);
    }).catch(() => {
      if (!cancelled) setViewSettingsEditable(false);
    });

    return () => { cancelled = true; };
  }, [context?.activeViewId, context?.canWrite, context?.databasePageId, context?.databaseDoc,
    context?.dataSource?.type, context?.isDashboardWidget, context?.isDocumentBlock, context?.loadViewMeta,
    context?.readOnly, context?.templateEditingRowId, context?.workspaceId, sourceViewId, subtable]);

  const [rowIds, setRowIds] = useState<string[]>(() => {
    const data = cell.data;

    return data instanceof Y.Array ? (data.toJSON() as RelationCellData) ?? [] : [];
  });
  const [loading, setLoading] = useState(() => rowIds.length > 0);
  const [rowTexts, setRowTexts] = useState<Record<string, { documentIdentity: symbol; text: string }>>({});
  const hasRelatedRows = rowIds.length > 0;

  const navigateToView = context?.navigateToView;

  const handleRowTextChange = useCallback((rowId: string, rowDoc: YDoc, text: string) => {
    // Retain an identity token rather than a potentially destroyed collab.
    const documentIdentity = getRowDocSearchIdentity(rowDoc);

    setRowTexts((current) =>
      current[rowId]?.documentIdentity === documentIdentity && current[rowId]?.text === text
        ? current
        : { ...current, [rowId]: { documentIdentity, text } }
    );
  }, []);
  // Search and rendering use one projection. A deleted/inaccessible target,
  // or a replacement row shell, must not retain an old resolved title.
  const liveRowIdSet = liveRelatedRowIds === null ? null : new Set(liveRelatedRowIds);
  const displayedRowIds = noAccess || !relatedFieldId
    ? []
    : rowIds.filter((rowId) => rows?.[rowId] && (liveRowIdSet === null || liveRowIdSet.has(rowId)));
  const searchText = displayedRowIds.reduce((result, rowId) => {
    const cached = rowTexts[rowId];
    const rowDoc = rows?.[rowId];
    const text = rowDoc && cached?.documentIdentity === getRowDocSearchIdentity(rowDoc) ? cached?.text : '';

    return text ? `${result}${result ? ' ' : ''}${text}` : result;
  }, '');

  useEffect(() => {
    onTextChange?.(searchText);
  }, [onTextChange, searchText]);

  const handleUpdateRowIds = useCallback(() => {
    const data = cell?.data;

    if (!data || !(data instanceof Y.Array)) {
      setRowIds([]);
      return;
    }

    const ids = (data.toJSON() as RelationCellData) ?? [];

    setRowIds((current) =>
      current.length === ids.length && current.every((rowId, index) => rowId === ids[index]) ? current : ids
    );
  }, [cell.data]);

  useEffect(() => {
    setRelatedViewId(null);
    setDatabaseDoc(null);
    setRelatedFieldId(undefined);
    setRelatedField(undefined);
    setLiveRelatedRowIds(null);
    setRows(undefined);
    setNoAccess(false);
    setRelatedViewCanWrite(false);

    if (!relatedDatabaseId || !hasRelatedRows) {
      setLoading(false);
      return;
    }

    setLoading(true);

    if (!getViewIdFromDatabaseId || !loadView) {
      setRelatedViewId(null);
      setNoAccess(true);
      setLoading(false);
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const viewId = await getViewIdFromDatabaseId(relatedDatabaseId);

        if (cancelled) return;

        if (!viewId) {
          setRelatedViewId(null);
          setNoAccess(true);
          setLoading(false);
          return;
        }

        setNoAccess(false);
        setRelatedViewId(viewId);

        const [viewDoc, viewMeta] = await Promise.all([
          loadView(viewId, false, false, {
            databaseId: relatedDatabaseId,
            databaseMetadataOnly: true,
          }),
          subtable && loadViewMeta
            ? loadViewMeta(viewId, undefined, { authoritative: true }).catch(() => null)
            : Promise.resolve(null),
        ]);

        if (cancelled) return;

        if (!viewDoc || (subtable && (viewDoc.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase | undefined)?.get(YjsDatabaseKey.id) !== relatedDatabaseId)) {
          throw new Error('No access');
        }

        setRelatedViewCanWrite(
          Boolean(
            subtable &&
              viewMeta?.view_id === viewId &&
              !viewMeta.is_locked &&
              (viewMeta.access_level ?? AccessLevel.ReadOnly) >= AccessLevel.ReadAndWrite
          )
        );
        setDatabaseDoc(viewDoc);
      } catch (e) {
        if (cancelled) return;
        console.error(e);
        setRelatedViewId(null);
        setNoAccess(true);
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [getViewIdFromDatabaseId, hasRelatedRows, loadView, loadViewMeta, relatedDatabaseId, restoreRevision, subtable]);

  useEffect(() => {
    if (!hasRelatedRows) {
      setRows({});
      setLoading(false);
      return;
    }

    if (!relatedViewId || !docGuid || !relatedFieldId) return;

    if (!createRow) {
      setNoAccess(true);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const rowObserverCleanups = new Map<string, () => void>();
    const liveRelatedRowIdSet = liveRelatedRowIds === null ? null : new Set(liveRelatedRowIds);
    const targetRowIds = subtable ? (independent ? liveRelatedRowIds ?? [] : scopedSubtableRows(rowIds, liveRelatedRowIds)).slice(0, limit) :
      liveRelatedRowIdSet === null ? rowIds : rowIds.filter((rowId) => liveRelatedRowIdSet.has(rowId));

    if (targetRowIds.length === 0) {
      setRows({});
      setLoading(false);
      return;
    }

    setLoading(true);

    void (async () => {
      // Load all rows in parallel instead of sequentially (async-parallel optimization)
      const rowResults = await Promise.allSettled(
        targetRowIds.map(async (rowId) => {
          const rowDoc = await createRow(getRowKey(docGuid, rowId));

          return [rowId, rowDoc] as const;
        })
      );

      if (cancelled) return;

      const rowEntries: Array<readonly [string, YDoc]> = [];

      rowResults.forEach((result) => {
        if (result.status === 'fulfilled') {
          rowEntries.push(result.value);
        } else {
          console.error(result.reason);
        }
      });

      const rows: Record<string, YDoc> = Object.fromEntries(rowEntries);
      const pendingRowIds = new Set<string>();

      setRows(rows);
      rowEntries.forEach(([rowId, rowDoc]) => {
        if (isRowStructurallyHydrated(rowDoc)) return;

        pendingRowIds.add(rowId);
        const markReady = () => {
          if (cancelled || !isRowStructurallyHydrated(rowDoc)) return;

          pendingRowIds.delete(rowId);
          rowObserverCleanups.get(rowId)?.();
          rowObserverCleanups.delete(rowId);
          if (pendingRowIds.size === 0) setLoading(false);
        };

        rowObserverCleanups.set(rowId, subscribeSharedYjsDeep(rowDoc.getMap(YjsEditorKey.data_section), markReady));
        // Subscribe before reading so hydration cannot land between the final
        // readiness check and observer installation.
        markReady();
      });
      setLoading(pendingRowIds.size > 0);
    })();

    return () => {
      cancelled = true;
      rowObserverCleanups.forEach((cleanup) => cleanup());
      rowObserverCleanups.clear();
    };
  }, [createRow, docGuid, hasRelatedRows, independent, liveRelatedRowIds, relatedFieldId, relatedViewId, rowIds, restoreRevision, subtable, limit, retryRows]);

  useEffect(() => {
    handleUpdateRowIds();
    const data = cell.data;

    if (!(data instanceof Y.Array)) return;

    data.observe(handleUpdateRowIds);
    return () => {
      data.unobserve(handleUpdateRowIds);
    };
  }, [cell.data, handleUpdateRowIds]);

  useEffect(() => {
    if (!databaseDoc) return;
    const sharedRoot = databaseDoc.getMap(YjsEditorKey.data_section);
    let observedDatabase: YDatabase | undefined;
    let cleanupFields: (() => void) | undefined;
    let membershipCleanups: Array<() => void> = [];

    const updateSubtableColumns = () => {
      if (!subtable) return;
      const next = observedDatabase ? getRelatedSubtableColumns(observedDatabase, relatedViewId, savedViewSettings.columns) : [];
      setColumns((current) => current.length === next.length && current.every((column, index) =>
        column.field === next[index].field && column.id === next[index].id && column.name === next[index].name)
        ? current : next);
    };

    const updatePrimaryField = () => {
      updateSubtableColumns();
      if (!observedDatabase) {
        setRelatedFieldId(undefined);
        setRelatedField(undefined);
        return;
      }

      const primaryFieldId = getPrimaryFieldId(observedDatabase);

      setRelatedFieldId(primaryFieldId);
      setRelatedField(primaryFieldId ? observedDatabase.get(YjsDatabaseKey.fields)?.get(primaryFieldId) : undefined);
      setNoAccess(!primaryFieldId);
      if (!primaryFieldId) setLoading(false);
    };

    const updateMembership = () => {
      const databaseRowIds = observedDatabase ? getLiveDatabaseRowIds(observedDatabase) : null;
      const databaseRowIdSet = databaseRowIds === null ? null : new Set(databaseRowIds);
      const nextLiveRowIds = databaseRowIdSet === null ? null : independent && observedDatabase
        ? orderSubtableRowIds(observedDatabase, relatedViewId ?? '', rowIds)
        : rowIds.filter((rowId) => databaseRowIdSet.has(rowId)).sort();

      setLiveRelatedRowIds((current) => {
        if (current === nextLiveRowIds) return current;
        if (current === null || nextLiveRowIds === null) return nextLiveRowIds;
        return current.length === nextLiveRowIds.length && current.every((id, index) => id === nextLiveRowIds[index])
          ? current
          : nextLiveRowIds;
      });
    };

    const detachMembership = () => {
      membershipCleanups.forEach((cleanup) => cleanup());
      membershipCleanups = [];
    };

    const attachMembership = () => {
      detachMembership();

      const database = observedDatabase;
      const views = database?.get(YjsDatabaseKey.views);
      const metas = database?.get(YjsDatabaseKey.metas);

      if (metas) {
        const handleMetasChange = (event: Y.YMapEvent<unknown>) => {
          if (event.keysChanged.has(YjsDatabaseKey.iid)) updateMembership();
        };

        metas.observe(handleMetasChange);
        membershipCleanups.push(() => metas.unobserve(handleMetasChange));
      }

      if (views) {
        const handleViewsChange = () => attachMembership();

        views.observe(handleViewsChange);
        membershipCleanups.push(() => views.unobserve(handleViewsChange));

        views.forEach((view: YDatabaseView) => {
          const handleViewChange = (event: Y.YMapEvent<unknown>) => {
            if (event.keysChanged.has(YjsDatabaseKey.row_orders) || event.keysChanged.has(YjsDatabaseKey.is_inline) ||
              (subtable && [YjsDatabaseKey.field_orders, YjsDatabaseKey.field_settings, YjsDatabaseKey.layout]
                .some((key) => event.keysChanged.has(key)))) {
              attachMembership();
            }
          };

          const rowOrders = view.get(YjsDatabaseKey.row_orders);

          if (subtable) {
            const orders = view.get(YjsDatabaseKey.field_orders);
            const settings = view.get(YjsDatabaseKey.field_settings);
            if (orders) membershipCleanups.push(subscribeSharedYjsDeep(orders, updateSubtableColumns));
            if (settings) membershipCleanups.push(subscribeSharedYjsDeep(settings, updateSubtableColumns));
          }
          view.observe(handleViewChange);
          membershipCleanups.push(() => view.unobserve(handleViewChange));

          if (rowOrders) {
            const handleRowOrdersChange = () => updateMembership();

            rowOrders.observe(handleRowOrdersChange);
            membershipCleanups.push(() => rowOrders.unobserve(handleRowOrdersChange));
          }
        });
      }

      updateMembership();
      updateSubtableColumns();
    };

    const attachFields = () => {
      cleanupFields?.();
      cleanupFields = undefined;

      const fields = observedDatabase?.get(YjsDatabaseKey.fields);

      if (fields) cleanupFields = subscribeSharedYjsDeep(fields, updatePrimaryField);
      updatePrimaryField();
    };

    const handleDatabaseChange = (event: Y.YMapEvent<unknown>) => {
      if (event.keysChanged.has(YjsDatabaseKey.fields)) attachFields();
      if (event.keysChanged.has(YjsDatabaseKey.views) || event.keysChanged.has(YjsDatabaseKey.metas)) {
        attachMembership();
      }
    };

    const attachDatabase = () => {
      observedDatabase?.unobserve(handleDatabaseChange);
      cleanupFields?.();
      cleanupFields = undefined;
      detachMembership();

      observedDatabase = sharedRoot.get(YjsEditorKey.database) as YDatabase | undefined;

      if (!observedDatabase) {
        setRelatedFieldId(undefined);
        setRelatedField(undefined);
        setLiveRelatedRowIds(null);
        setLoading(hasRelatedRows);
        return;
      }

      observedDatabase.observe(handleDatabaseChange);
      attachFields();
      attachMembership();
    };

    const handleSharedRootChange = (event: Y.YMapEvent<unknown>) => {
      if (event.keysChanged.has(YjsEditorKey.database)) attachDatabase();
    };

    sharedRoot.observe(handleSharedRootChange);
    attachDatabase();

    return () => {
      sharedRoot.unobserve(handleSharedRootChange);
      observedDatabase?.unobserve(handleDatabaseChange);
      cleanupFields?.();
      detachMembership();
    };
  }, [databaseDoc, hasRelatedRows, independent, relatedViewId, rowIds, subtable, savedViewSettings.columns]);

  useEffect(() => {
    if (columns.length > 0 && subtableSort && !sortColumn) setSubtableSort(null);
  }, [columns.length, sortColumn, subtableSort]);

  useEffect(() => {
    if (columns.length > 0 && range && !rangeColumn) {
      setRange(null);
      setRangeDraft(emptyRangeDraft);
      setRangeInvalid(false);
    }
  }, [columns.length, range, rangeColumn]);

  useEffect(() => {
    if (columns.length > 0 && checkColumnId && !checkColumn) {
      setCheckColumnId('');
      setCheckState('');
    }
  }, [checkColumn, checkColumnId, columns.length]);

  useEffect(() => {
    if (columns.length > 0 && dateColumnId && !dateColumn) {
      setDateColumnId('');
      setDatePresence('');
      setDateBounds(null);
      setDateRangeDraft(emptyDateRange);
      setDateRangeError(false);
    }
  }, [columns.length, dateColumn, dateColumnId]);

  useEffect(() => {
    if (columns.length > 0 && selectFieldId && !selectColumn) {
      setSelectFieldId('');
      setSelectOptionId('');
    }
  }, [columns.length, selectColumn, selectFieldId]);

  useEffect(() => {
    if (!viewProjectionActive || !rows || noAccess) return;
    // Only watch documents already loaded by the bounded, linked-row page.
    const refresh = () => refreshSubtableProjection((revision) => revision + 1);
    const cleanups = Object.values(rows).map((rowDoc) =>
      subscribeSharedYjsDeep(rowDoc.getMap(YjsEditorKey.data_section), refresh)
    );
    columns.forEach(({ field }) => cleanups.push(subscribeSharedYjsDeep(field, refresh)));
    return () => cleanups.forEach((unsubscribe) => unsubscribe());
  }, [columns, noAccess, rows, viewProjectionActive]);

  const draftViewSettings = useMemo((): RelatedSubtableViewSettings => {
    const settings: RelatedSubtableViewSettings = {};
    if (savedViewSettings.columns) settings.columns = savedViewSettings.columns;
    if (sortColumn && subtableSort) settings.sort = subtableSort;
    if (showTotals) settings.showTotals = true;
    if (rangeColumn && range) settings.range = range;
    if (checkColumn && checkState) settings.checkbox = { id: checkColumn.id, state: checkState };
    if (dateColumn && datePresence) {
      if (datePresence !== 'between') settings.date = { id: dateColumn.id, presence: datePresence };
      else if (activeDateBounds) settings.date = {
        id: dateColumn.id,
        presence: datePresence,
        from: activeDateBounds.from,
        to: activeDateBounds.to,
        start: activeDateBounds.start,
        end: activeDateBounds.end,
        persian: activeDateBounds.persian,
      };
    }
    if (selectColumn && selectOptionId) settings.select = { id: selectColumn.id, optionId: selectOptionId };
    return settings;
  }, [activeDateBounds, checkColumn, checkState, dateColumn, datePresence, range, rangeColumn,
    selectColumn, selectOptionId, showTotals, sortColumn, subtableSort, savedViewSettings.columns]);
  const draftViewSettingsJson = useMemo(() => serializeRelatedSubtableViewSettings(draftViewSettings), [draftViewSettings]);
  const savedViewSettingsJson = useMemo(() => serializeRelatedSubtableViewSettings(savedViewSettings), [savedViewSettings]);
  const viewSettingsChanged = draftViewSettingsJson !== savedViewSettingsJson;

  const saveViewSettings = useCallback(async () => {
    const currentContext = contextRef.current;
    const currentViewId = currentContext?.activeViewId || currentContext?.databasePageId;
    const workspaceId = currentContext?.workspaceId;
    if (savingViewSettings || !viewSettingsEditable || !currentContext || !currentViewId || !workspaceId ||
        !currentContext.loadViewMeta || !currentContext.databaseDoc || currentContext.canWrite !== true ||
        currentContext.readOnly || currentContext.dataSource?.type === 'history' || currentContext.isDashboardWidget ||
        currentContext.isDocumentBlock || currentContext.templateEditingRowId) return;

    setSavingViewSettings(true);
    setViewSettingsError(false);
    const expectedSerialized = serializeRelatedSubtableViewSettings(savedSettingsRef.current);
    const nextSettings = parseRelatedSubtableViewSettings(draftViewSettingsJson);
    try {
      const meta = await currentContext.loadViewMeta(currentViewId, undefined, { authoritative: true });
      const latest = contextRef.current;
      if (!latest || latest.databaseDoc !== currentContext.databaseDoc ||
          (latest.activeViewId || latest.databasePageId) !== currentViewId || latest.workspaceId !== workspaceId ||
          latest.canWrite !== true || latest.readOnly || latest.dataSource?.type === 'history' ||
          latest.isDashboardWidget || latest.isDocumentBlock || latest.templateEditingRowId || !meta ||
          meta.view_id !== currentViewId || (meta.workspace_id && meta.workspace_id !== workspaceId) || meta.is_locked ||
          (meta.access_level !== undefined && meta.access_level < AccessLevel.ReadAndWrite)) {
        throw new Error('View access changed');
      }

      const sourceRoot = latest.databaseDoc.getMap(YjsEditorKey.data_section);
      const sourceDatabase = sourceRoot.get(YjsEditorKey.database) as YDatabase | undefined;
      const sourceView = sourceDatabase?.get(YjsDatabaseKey.views)?.get(currentViewId);
      const sourceField = sourceDatabase?.get(YjsDatabaseKey.fields)?.get(fieldId);
      if (!sourceDatabase || !sourceView || readRelatedSubtable(sourceField) !== relatedDatabaseId ||
          serializeRelatedSubtableViewSettings(readRelatedSubtableViewSettings(sourceView, fieldId)) !== expectedSerialized) {
        throw new Error('View settings changed');
      }

      runDatabaseAction(latest.databaseDoc, {
        type: 'relatedSubtable.view-settings.update',
        fieldId,
        policy: 'capture',
      }, () => writeRelatedSubtableViewSettings(sourceView, fieldId, nextSettings));
      setSavedViewSettings(nextSettings);
      setViewSettingsError(false);
    } catch {
      setViewSettingsError(true);
    } finally {
      setSavingViewSettings(false);
    }
  }, [draftViewSettingsJson, fieldId, relatedDatabaseId, savingViewSettings, viewSettingsEditable]);

  if (subtable) {
    const scoped = independent ? liveRelatedRowIds ?? [] : scopedSubtableRows(rowIds, liveRelatedRowIds);
    const page = scoped.slice(0, limit);
    const displayed = page.filter((rowId) => rows?.[rowId]);
    const canRetryRows = displayed.length < page.length;
    const hasUnavailableRows = canRetryRows || scoped.length < new Set(rowIds).size;

    if (noAccess) return <p role='status' className='text-text-secondary'>{t('relatedSubtables.targetUnavailable')}</p>;
    if (!hasRelatedRows) return <p className='text-sm text-text-secondary'>{t('relatedSubtables.empty')}</p>;
    if (loading || liveRelatedRowIds === null) return <p role='status'>{t('loading')}</p>;
    const unavailable = hasUnavailableRows ? (
      <div className='flex flex-wrap items-center gap-2 text-sm text-text-secondary'>
        <p role='status'>{t('relatedSubtables.unavailableRows')}</p>
        {canRetryRows && (
          <button type='button' className='rounded px-2 py-1 text-text-action'
            onClick={() => setRetryRows((n) => n + 1)}>{t('relatedSubtables.retryRows')}</button>
        )}
      </div>
    ) : null;
    const sourceDatabase = databaseDoc?.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase | undefined;
    const sourceTable = relatedViewId && navigateToView && relatedViewId !== viewId && relatedDatabaseId &&
      sourceDatabase?.get(YjsDatabaseKey.id) === relatedDatabaseId ? (
        <button type='button' className='min-h-7 rounded px-1 text-sm text-text-action focus-visible:outline focus-visible:outline-2'
          onClick={async (event) => {
            event.stopPropagation();
            if (openingOriginal.current || sourceDatabase?.get(YjsDatabaseKey.id) !== relatedDatabaseId) return;
            openingOriginal.current = true;
            try {
              await navigateToView(relatedViewId);
            } catch {
              notify.error(t('relatedSubtables.openOriginalTableFailed'));
            } finally {
              openingOriginal.current = false;
            }
          }}>
          {t('relatedSubtables.openOriginalTable')}
        </button>
      ) : null;
    const moreRows = columns.length > 0 && scoped.length > limit ? (
      <button type='button' onClick={() => setLimit((n) => n + 20)}
        className='mt-2 rounded px-2 py-1 text-text-action'>{t('relatedSubtables.moreRows')}</button>
    ) : null;
    if (!displayed.length || !columns.length) {
      return (
        <div>
          {sourceTable}
          {unavailable ?? <p className='text-sm text-text-secondary'>{t('relatedSubtables.empty')}</p>}
          {moreRows}
        </div>
      );
    }

    const matchedText = searchActive ? displayed.filter((id) => {
      const cells = relatedRowCells(rows?.[id]);
      return columns.some((column) => {
        const cell = cells?.get(column.id);
        return Boolean(cell && normalizeDatabaseSearchText(decodeCellToText(cell, column.field)).includes(searchNeedle));
      });
    }) : displayed;
    const matchedChecks = checkState && checkColumn ? matchedText.filter((id) => {
      const cells = relatedRowCells(rows?.[id]);
      return Boolean(cells && readSubtableCheckbox(cells.get(checkColumn.id)) === checkState);
    }) : matchedText;
    const matchedDates = hasDateFilter && dateColumn ? matchedChecks.filter((id) => {
      const cells = relatedRowCells(rows?.[id]);
      if (!cells) return false;
      const cell = cells.get(dateColumn.id);
      const presence = readDatePresence(cell, dateColumn.field);
      if (!activeDateBounds) return presence === datePresence;
      if (presence !== 'recorded') return false;
      const seconds = readSubtableSortKey(cell, dateColumn.field, FieldType.DateTime);
      return typeof seconds === 'number' &&
        (activeDateBounds.start === null || seconds * 1000 >= activeDateBounds.start) &&
        (activeDateBounds.end === null || seconds * 1000 < activeDateBounds.end);
    }) : matchedChecks;
    const validOptions = selectColumn ? readRegisteredOptions(selectColumn.field) : new Map<string, string>();
    const optionNameCounts = new Map<string, number>();
    const displayedOptions = Array.from(validOptions, ([id, rawName]) => {
      const name = rawName || t('relatedSubtables.untitledField');
      const occurrence = (optionNameCounts.get(name) ?? 0) + 1;
      optionNameCounts.set(name, occurrence);
      return { id, name, occurrence };
    });
    const matchedOptions = selectColumn && selectOptionId ? matchedDates.filter((id) => {
      if (!validOptions.has(selectOptionId)) return false;
      const cell = relatedRowCells(rows?.[id])?.get(selectColumn.id);
      if (!cell || Number(cell.get(YjsDatabaseKey.field_type)) !== Number(selectColumn.field.get(YjsDatabaseKey.type))) return false;
      const stored = cell.get(YjsDatabaseKey.data);
      return typeof stored === 'string' && stored.split(',').includes(selectOptionId);
    }) : matchedDates;
    const visible = rangeColumn && range ? matchedOptions.filter((id) => {
      const cells = relatedRowCells(rows?.[id]);
      if (!cells) return false;
      const cell = cells.get(rangeColumn.id);
      if (range.emptyOnly) {
        if (!cell) return true;
        if (Number(cell.get(YjsDatabaseKey.field_type)) !== FieldType.Number) return false;
        const stored = cell.get(YjsDatabaseKey.data);
        return stored === undefined || stored === null || (typeof stored === 'string' && !stored.trim());
      }
      const value = cell ? decodeCellForSort(cell, rangeColumn.field) : '';
      return typeof value === 'number' && Number.isFinite(value) &&
        (range.minimum === null || value >= range.minimum) && (range.maximum === null || value <= range.maximum);
    }) : matchedOptions;

    const sortType = sortColumn ? Number(sortColumn.field.get(YjsDatabaseKey.type)) : undefined;
    const ranks = sortColumn && sortType === FieldType.SingleSelect
      ? new Map(Array.from(readRegisteredOptions(sortColumn.field).keys(), (id, index) => [id, index] as const))
      : undefined;
    const ordered = sortColumn && subtableSort && collator && sortType !== undefined ? visible.map((id) => {
      const cell = relatedRowCells(rows?.[id])?.get(sortColumn.id);
      return { id, key: readSubtableSortKey(cell, sortColumn.field, sortType, ranks) };
    }).sort((first, second) => {
      if (first.key === null || second.key === null) {
        return first.key === second.key ? 0 : first.key === null ? 1 : -1;
      }
      const order = typeof first.key === 'number' && typeof second.key === 'number'
        ? first.key - second.key : collator.compare(String(first.key), String(second.key));
      return subtableSort.direction === 'ascending' ? order : -order;
    }).map(({ id }) => id) : visible;

    const canEditRelatedRows = Boolean(
      context &&
        relatedViewCanWrite &&
        context.canWrite === true &&
        !context.readOnly &&
        context.dataSource?.type !== 'history'
    );

    const selectedRangeColumn = numericColumns.find((column) => column.id === rangeDraft.id) ?? numericColumns[0];
    const applyRange = () => {
      if (selectedRangeColumn && rangeDraft.emptyOnly) {
        setRangeInvalid(false);
        setRange({ id: selectedRangeColumn.id, minimum: null, maximum: null, emptyOnly: true });
        return;
      }
      const minimum = parseRangeLimit(rangeDraft.minimum);
      const maximum = parseRangeLimit(rangeDraft.maximum);
      if (!selectedRangeColumn || Number.isNaN(minimum) || Number.isNaN(maximum) ||
          (minimum !== null && maximum !== null && minimum > maximum)) {
        setRangeInvalid(true);
        return;
      }
      setRangeInvalid(false);
      setRange(minimum === null && maximum === null ? null : { id: selectedRangeColumn.id, minimum, maximum, emptyOnly: false });
    };
    const resetRange = () => {
      setRangeDraft(emptyRangeDraft);
      setRangeInvalid(false);
      setRange(null);
    };

    const hasFilters = searchActive || Boolean(rangeColumn || (checkColumn && checkState) ||
      hasDateFilter || (selectColumn && selectOptionId));

    const canMoveRows = Boolean(independent && canEditRelatedRows && sourceRowId && sourceViewId && relatedViewId &&
      databaseDoc && context?.loadViewMeta && !context.isDashboardWidget && !context.isDocumentBlock &&
      !context.templateEditingRowId && !sortColumn && !hasFilters);

    const moveRow = async (rowId: string, direction: SubtableMoveDirection) => {
      if (!canMoveRows || movingRowRef.current || !context || !sourceRowId || !sourceViewId || !relatedViewId ||
          !databaseDoc || !rows || !context.loadViewMeta) return;

      movingRowRef.current = true;
      setMovingRow(true);
      const session = captureTokenSession();

      try {
        const sourceRow = context.rowMap?.[sourceRowId] ?? await context.ensureRow?.(sourceRowId);
        const hydrated = sourceRow ? await waitForDatabaseRowHydration(sourceRow) : null;
        const [sourceMeta, targetMeta] = await Promise.all([
          context.loadViewMeta(sourceViewId, undefined, { authoritative: true }),
          context.loadViewMeta(relatedViewId, undefined, { authoritative: true }),
        ]);
        const current = contextRef.current;

        if (!hydrated || !isTokenSessionCurrent(session) || !current || current.databaseDoc !== context.databaseDoc ||
            (current.activeViewId || current.databasePageId) !== sourceViewId || current.workspaceId !== context.workspaceId ||
            current.canWrite !== true || current.readOnly || current.dataSource?.type === 'history' || current.isDashboardWidget ||
            current.isDocumentBlock || current.templateEditingRowId || targetDocRef.current !== databaseDoc ||
            !sourceMeta || sourceMeta.view_id !== sourceViewId || sourceMeta.is_locked ||
            (sourceMeta.workspace_id && sourceMeta.workspace_id !== context.workspaceId) ||
            (sourceMeta.access_level ?? 0) < AccessLevel.ReadAndWrite || !targetMeta || targetMeta.view_id !== relatedViewId ||
            targetMeta.is_locked || (targetMeta.workspace_id && targetMeta.workspace_id !== context.workspaceId) ||
            (targetMeta.access_level ?? 0) < AccessLevel.ReadAndWrite) throw new Error('Subtable access changed');
        moveIndependentSubtableRow({ sourceDoc: current.databaseDoc, sourceRowDoc: hydrated, sourceRowId,
          fieldId, targetDoc: databaseDoc, targetRows: rows, rowId, direction });
      } catch {
        notify.error(t('relatedSubtables.moveRowFailed'));
      } finally {
        movingRowRef.current = false;
        setMovingRow(false);
      }
    };

    const formatCount = new Intl.NumberFormat(locale);
    const clearFilters = () => {
      resultCountRef.current?.focus();
      setSubtableQuery('');
      resetRange();
      setCheckColumnId('');
      setCheckState('');
      setDateColumnId('');
      setDatePresence('');
      setDateBounds(null);
      setDateRangeDraft(emptyDateRange);
      setDateRangeError(false);
      setSelectFieldId('');
      setSelectOptionId('');
    };

    const totals = showTotals ? numericColumns.map(({ id, field, name }) => {
      const values = visible.flatMap((rowId) => {
        const cell = relatedRowCells(rows?.[rowId])?.get(id);
        const value = cell ? decodeCellForSort(cell, field) : '';
        return typeof value === 'number' && Number.isFinite(value) ? [value] : [];
      });
      const total = values.length ? arithmeticSum(values) : null;
      return { id, name, total };
    }) : [];
    const formatTotal = new Intl.NumberFormat(locale, { maximumSignificantDigits: 15 });
    const formatRangeLimit = rangeColumn ? new Intl.NumberFormat(locale, { maximumSignificantDigits: 17 }) : null;

    const rotateSort = (id: string) => setSubtableSort((current) =>
      current?.id !== id ? { id, direction: 'ascending' }
        : current.direction === 'ascending' ? { id, direction: 'descending' } : null
    );

    return (
      <div className='min-w-0 max-w-full'>
        {unavailable}
        <div className='my-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary'>
          <p ref={resultCountRef} tabIndex={-1} aria-live='polite' aria-atomic='true' data-testid='subtable-result-count'>
            {t('relatedSubtables.loadedResultCount', {
              visible: formatCount.format(visible.length),
              loaded: formatCount.format(displayed.length),
            })}
          </p>
          {sourceTable}
          {hasFilters && (
            <button type='button' onClick={clearFilters}
              className='min-h-7 rounded px-1 text-text-action focus-visible:outline focus-visible:outline-2'>
              {t('relatedSubtables.clearAllFilters')}
            </button>
          )}
        </div>
        {viewSettingsReady && (
          <div className='my-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary'>
            <button type='button' disabled={!viewSettingsEditable || !viewSettingsChanged || savingViewSettings}
              aria-busy={savingViewSettings || undefined}
              onClick={() => void saveViewSettings()}
              className='min-h-8 rounded border border-border-primary px-2 text-text-action enabled:hover:bg-fill-content-hover disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2'>
              {savingViewSettings ? t('relatedSubtables.savingViewSettings') : t('relatedSubtables.saveViewSettings')}
            </button>
            <span>{viewSettingsEditable
              ? viewSettingsChanged ? t('relatedSubtables.viewSettingsUnsaved') : t('relatedSubtables.viewSettingsSaved')
              : t('relatedSubtables.viewSettingsReadOnly')}</span>
            {viewSettingsError && <p role='alert' className='text-text-error'>{t('relatedSubtables.viewSettingsFailed')}</p>}
          </div>
        )}
        {(displayed.length > 1 || subtableQuery.length > 0) && (
          <input type='search' dir='auto' value={subtableQuery} maxLength={256}
            aria-label={t('relatedSubtables.searchLoadedRows')}
            placeholder={t('relatedSubtables.searchLoadedRows')}
            className='my-2 w-full max-w-xs rounded border border-border-primary bg-transparent px-2 py-1 text-sm'
            onChange={(event) => setSubtableQuery(event.target.value)} />
        )}
        {numericColumns.length > 0 && (
          <div className='my-2'>
            <button type='button' ref={rangeToggleRef} aria-expanded={rangeOpen} onClick={() => setRangeOpen((open) => !open)}
              className='rounded px-2 py-1 text-sm text-text-action focus-visible:outline focus-visible:outline-2'>
              {t('relatedSubtables.rangeFilter')}
            </button>
            {range && rangeColumn && formatRangeLimit && (
              <div role='group' aria-label={t('relatedSubtables.rangeApplied')}
                className='my-1 flex w-fit max-w-full flex-wrap items-center gap-x-3 gap-y-1 rounded border border-border-primary px-2 py-1 text-xs text-text-secondary'>
                <span>{t('relatedSubtables.rangeApplied')}: <bdi>{rangeColumn.name || t('relatedSubtables.untitledField')}</bdi></span>
                {range.emptyOnly && <span>{t('relatedSubtables.rangeModeEmpty')}</span>}
                {range.minimum !== null && <span>{t('relatedSubtables.rangeMinimum')}: <bdi>{formatRangeLimit.format(range.minimum)}</bdi></span>}
                {range.maximum !== null && <span>{t('relatedSubtables.rangeMaximum')}: <bdi>{formatRangeLimit.format(range.maximum)}</bdi></span>}
                <button type='button' onClick={() => { rangeToggleRef.current?.focus(); resetRange(); }}
                  className='min-h-7 rounded px-1 text-text-action focus-visible:outline focus-visible:outline-2'>
                  {t('relatedSubtables.rangeRemoveApplied')}
                </button>
              </div>
            )}
            {rangeOpen && (
              <fieldset className='mt-2 flex min-w-0 flex-wrap items-end gap-2 rounded border border-border-primary p-2 text-sm'>
                <legend className='px-1'>{t('relatedSubtables.rangeScope')}</legend>
                <label className='grid min-w-0 gap-1'>
                  {t('relatedSubtables.rangeColumn')}
                  <select value={selectedRangeColumn?.id ?? ''} className='max-w-full rounded border border-border-primary bg-transparent p-1'
                    onChange={(event) => { setRangeDraft((draft) => ({ ...draft, id: event.target.value, minimum: '', maximum: '' })); setRangeInvalid(false); }}>
                    {numericColumns.map(({ id, name }) => <option key={id} value={id}>{name || t('relatedSubtables.untitledField')}</option>)}
                  </select>
                </label>
                <label className='grid min-w-0 gap-1'>
                  {t('relatedSubtables.rangeMode')}
                  <select value={rangeDraft.emptyOnly ? 'empty' : 'range'}
                    className='max-w-full rounded border border-border-primary bg-transparent p-1'
                    onChange={(event) => {
                      setRangeDraft((draft) => ({ ...draft, emptyOnly: event.target.value === 'empty' }));
                      setRangeInvalid(false);
                    }}>
                    <option value='range'>{t('relatedSubtables.rangeModeBetween')}</option>
                    <option value='empty'>{t('relatedSubtables.rangeModeEmpty')}</option>
                  </select>
                </label>
                {!rangeDraft.emptyOnly && (['minimum', 'maximum'] as const).map((key) => (
                  <label key={key} className='grid gap-1'>
                    {t(key === 'minimum' ? 'relatedSubtables.rangeMinimum' : 'relatedSubtables.rangeMaximum')}
                    <input inputMode='decimal' dir='ltr' value={rangeDraft[key]} maxLength={32}
                      aria-invalid={rangeInvalid || undefined}
                      className='w-24 rounded border border-border-primary bg-transparent p-1'
                      onChange={(event) => { setRangeDraft((draft) => ({ ...draft, [key]: event.target.value })); setRangeInvalid(false); }} />
                  </label>
                ))}
                <button type='button' onClick={applyRange} className='rounded p-1 text-text-action focus-visible:outline focus-visible:outline-2'>
                  {t('relatedSubtables.rangeApply')}
                </button>
                <button type='button' onClick={resetRange} className='rounded p-1 text-text-action focus-visible:outline focus-visible:outline-2'>
                  {t('relatedSubtables.rangeClear')}
                </button>
                {rangeInvalid && <p role='alert' className='w-full text-text-error'>{t('relatedSubtables.rangeInvalid')}</p>}
              </fieldset>
            )}
          </div>
        )}
        {checkColumn && (
          <fieldset className='my-2 flex min-w-0 flex-wrap gap-2 rounded border border-border-primary p-2 text-sm'>
            <legend className='px-1'>{t('relatedSubtables.checkboxFilter')}</legend>
            <label className='grid min-w-0 gap-1'>
              {t('relatedSubtables.checkboxColumn')}
              <select value={checkColumn.id} className='max-w-full rounded border border-border-primary bg-transparent p-1'
                onChange={(event) => { setCheckColumnId(event.target.value); setCheckState(''); }}>
                {checkboxColumns.map(({ id, name }) => <option key={id} value={id}>{name || t('relatedSubtables.untitledField')}</option>)}
              </select>
            </label>
            <label className='grid min-w-0 gap-1'>
              {t('relatedSubtables.checkboxState')}
              <select value={checkState} className='max-w-full rounded border border-border-primary bg-transparent p-1'
                onChange={(event) => {
                  const value = event.target.value;
                  if (value === '' || value === 'checked' || value === 'unchecked' || value === 'unknown') {
                    setCheckColumnId(checkColumn.id);
                    setCheckState(value);
                  }
                }}>
                <option value=''>{t('relatedSubtables.checkboxAll')}</option>
                {(['checked', 'unchecked', 'unknown'] as const).map((value) =>
                  <option value={value} key={value}>{t(checkboxLabels[value])}</option>)}
              </select>
            </label>
          </fieldset>
        )}
        {dateColumn && (
          <details className='my-2 rounded border border-border-primary p-2 text-sm'>
            <summary className='cursor-pointer text-text-action'>
              {t('relatedSubtables.datePresenceFilter')}
              {datePresence && <span className='ms-2'>{t(datePresenceLabels[datePresence])}</span>}
              {activeDateBounds && (
                <span className='ms-2'>
                  {activeDateBounds.from && <>{t('relatedSubtables.dateFrom')} <bdi dir='ltr'>{activeDateBounds.from}</bdi></>}
                  {activeDateBounds.to && <span className='ms-2'>{t('relatedSubtables.dateTo')} <bdi dir='ltr'>{activeDateBounds.to}</bdi></span>}
                </span>
              )}
            </summary>
            <div className='mt-2 flex min-w-0 flex-wrap gap-2'>
              <label className='grid min-w-0 gap-1'>
                {t('relatedSubtables.dateColumn')}
                <select value={dateColumn.id} className='max-w-full rounded border border-border-primary bg-transparent p-1'
                  onChange={(event) => {
                    setDateColumnId(event.target.value);
                    setDatePresence('');
                    setDateBounds(null);
                    setDateRangeDraft(emptyDateRange);
                    setDateRangeError(false);
                  }}>
                  {dateColumns.map(({ id, name }) => <option key={id} value={id}>{name || t('relatedSubtables.untitledField')}</option>)}
                </select>
              </label>
              <label className='grid min-w-0 gap-1'>
                {t('relatedSubtables.datePresence')}
                <select value={datePresence} className='max-w-full rounded border border-border-primary bg-transparent p-1'
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value === '' || value === 'recorded' || value === 'missing' || value === 'invalid' || value === 'between') {
                      setDateColumnId(dateColumn.id);
                      setDatePresence(value);
                      setDateBounds(null);
                      setDateRangeDraft(emptyDateRange);
                      setDateRangeError(false);
                    }
                  }}>
                  <option value=''>{t('relatedSubtables.datePresenceAll')}</option>
                  {(['recorded', 'missing', 'invalid', 'between'] as const).map((value) =>
                    <option value={value} key={value}>{t(datePresenceLabels[value])}</option>)}
                </select>
              </label>
            </div>
            {datePresence === 'between' && (
              <div className='mt-2 flex min-w-0 flex-wrap items-end gap-2'>
                {(['from', 'to'] as const).map((edge) => (
                  <label key={edge} className='grid min-w-0 gap-1'>
                    {t(edge === 'from' ? 'relatedSubtables.dateFrom' : 'relatedSubtables.dateTo')}
                    <Input dir='ltr' type='text' maxLength={10} value={dateRangeDraft[edge]}
                      aria-invalid={dateRangeError || undefined}
                      placeholder={persianDates ? '۱۴۰۵/۰۹/۱۵' : '2026-12-06'}
                      className='h-8 max-w-36' onChange={(event) => {
                        setDateRangeDraft((current) => ({ ...current, [edge]: event.target.value }));
                        setDateRangeError(false);
                      }} />
                  </label>
                ))}
                <button type='button' className='min-h-8 rounded px-2 text-text-action focus-visible:outline focus-visible:outline-2'
                  onClick={() => {
                    const result = parseSubtableDateBounds(dateRangeDraft, persianDates);
                    setDateRangeError(!result);
                    if (result) setDateBounds(result);
                  }}>{t('relatedSubtables.dateApply')}</button>
                {dateRangeError && <p role='alert' className='basis-full text-text-error'>{t('relatedSubtables.dateRangeInvalid')}</p>}
              </div>
            )}
          </details>
        )}
        {selectColumn && (
          <details className='my-2 rounded border border-border-primary p-2 text-sm'>
            <summary className='cursor-pointer text-text-action'>
              {t('relatedSubtables.selectFilter')}
              {selectOptionId && <bdi className='ms-2'>{validOptions.get(selectOptionId) || t('relatedSubtables.selectUnavailable')}</bdi>}
            </summary>
            <div className='mt-2 flex min-w-0 flex-wrap gap-2'>
              <label className='grid min-w-0 gap-1'>
                {t('relatedSubtables.selectColumn')}
                <select value={selectColumn.id} className='max-w-full rounded border border-border-primary bg-transparent p-1'
                  onChange={(event) => { setSelectFieldId(event.target.value); setSelectOptionId(''); }}>
                  {selectColumns.map(({ id, name }) => <option key={id} value={id}>{name || t('relatedSubtables.untitledField')}</option>)}
                </select>
              </label>
              <label className='grid min-w-0 gap-1'>
                {t('relatedSubtables.selectOption')}
                <select value={selectOptionId} className='max-w-full rounded border border-border-primary bg-transparent p-1'
                  onChange={(event) => { setSelectFieldId(selectColumn.id); setSelectOptionId(event.target.value); }}>
                  <option value=''>{t('relatedSubtables.selectAll')}</option>
                  {selectOptionId && !validOptions.has(selectOptionId) && (
                    <option value={selectOptionId} disabled>{t('relatedSubtables.selectUnavailable')}</option>
                  )}
                  {displayedOptions.map(({ id, name, occurrence }) => (
                    <option key={id} value={id}>{name}{(optionNameCounts.get(name) ?? 0) > 1 ? ` (${occurrence.toLocaleString(locale)})` : ''}</option>
                  ))}
                </select>
              </label>
            </div>
          </details>
        )}
        {hasFilters && visible.length === 0 && (
          <p role='status' className='text-sm text-text-secondary'>
            {t(rangeColumn || checkState || datePresence || selectOptionId ? 'relatedSubtables.rangeNoMatches' : 'relatedSubtables.noSearchMatches')}
          </p>
        )}
        {sortColumn && (
          <p className='text-xs text-text-secondary'>{t('relatedSubtables.sortLoadedRows')}</p>
        )}
        <div role='region' aria-label={t('relatedSubtables.title')} tabIndex={0}
          className='max-w-full overflow-x-auto rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px]'>
        <table className='w-full border-collapse text-start text-sm'>
          <caption className='sr-only'>{t('relatedSubtables.title')}</caption>
          <thead><tr>{columns.map(({ id, name, field }) => {
            const title = <bdi>{name || t('relatedSubtables.untitledField')}</bdi>;
            const direction = sortColumn?.id === id ? subtableSort?.direction : undefined;
            return (
              <th key={id} scope='col' aria-sort={direction} className='border-b border-border-primary p-2 text-start'>
                {sortableTypes.has(Number(field.get(YjsDatabaseKey.type))) ? (
                  <button type='button' onClick={() => rotateSort(id)} title={t('relatedSubtables.sortLoadedRows')}
                    className='inline-flex min-h-7 items-center gap-1 rounded px-1 text-start hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2'>
                    {title}<span aria-hidden='true' className='text-text-action'>
                      {direction === 'ascending' ? '↑' : direction === 'descending' ? '↓' : '↕'}
                    </span>
                  </button>
                ) : title}
              </th>
            );
          })}</tr></thead>
          {context && databaseDoc && relatedViewId && rows ? (
            <RelatedSubtableGrid
              context={context}
              databaseDoc={databaseDoc}
              viewId={relatedViewId}
              rows={rows}
              rowIds={ordered}
              columns={columns}
              canWrite={canEditRelatedRows}
              sourceRowId={sourceRowId}
              sourceFieldId={fieldId}
              onMoveRow={canMoveRows ? moveRow : undefined}
              movingRow={movingRow}
              renderReadOnlyCell={(_rowId, rowDoc, column) =>
                Number(column.field.get(YjsDatabaseKey.type)) === FieldType.Checkbox
                  ? t(checkboxLabels[readSubtableCheckbox(relatedRowCells(rowDoc)?.get(column.id))])
                  : <RelationPrimaryValue rowDoc={rowDoc} fieldId={column.id} field={column.field}
                    emptyLabel={column.id === columns[0]?.id ? t('relatedSubtables.untitledRow') : undefined} />
              }
              onOpenRow={navigateToRow
                ? (id, actions) => actions ? navigateToRow(id, relatedViewId !== viewId ? relatedViewId : undefined, {
                    relatedSubtableRowActions: actions,
                    permissions: { readOnly: !canEditRelatedRows, canWrite: canEditRelatedRows,
                      canComment: canEditRelatedRows && Boolean(context.canComment), canShare: false },
                  }) : navigateToRow(id, relatedViewId !== viewId ? relatedViewId : undefined)
                : undefined}
            />
          ) : (
            <tbody>{ordered.map((id) => {
              const rowDoc = rows?.[id];
              if (!rowDoc) return null;
              return (
                <tr key={id}>{columns.map((column, index) => {
                  const value = Number(column.field.get(YjsDatabaseKey.type)) === FieldType.Checkbox
                    ? t(checkboxLabels[readSubtableCheckbox(relatedRowCells(rowDoc)?.get(column.id))])
                    : <RelationPrimaryValue rowDoc={rowDoc} fieldId={column.id} field={column.field}
                      emptyLabel={index === 0 ? t('relatedSubtables.untitledRow') : undefined} />;
                  return (
                    <td key={column.id} dir='auto' className='min-w-24 break-words border-b border-border-primary p-2'>
                      {index === 0 && navigateToRow && relatedViewId ? (
                        <button type='button' className='text-start underline'
                          onClick={() => navigateToRow(id, relatedViewId !== viewId ? relatedViewId : undefined)}>
                          <span className='sr-only'>{t('relatedSubtables.openRow')} </span>{value}
                        </button>
                      ) : value}
                    </td>
                  );
                })}</tr>
              );
            })}</tbody>
          )}
        </table>
        </div>
        {numericColumns.length > 0 && (
          <div className='mt-2 text-sm'>
            <button type='button' aria-expanded={showTotals} onClick={() => setShowTotals((shown) => !shown)}
              className='rounded px-2 py-1 text-text-action focus-visible:outline focus-visible:outline-2'>
              {t(showTotals ? 'relatedSubtables.hideTotals' : 'relatedSubtables.showTotals')}
            </button>
            {showTotals && (
              <div className='rounded border border-border-primary p-2 text-start' role='status'>
                <p className='text-xs text-text-secondary'>{t('relatedSubtables.totalsScope')}</p>
                <dl className='mt-1 flex flex-wrap gap-x-4 gap-y-2'>
                  {totals.map(({ id, name, total }) => (
                    <div key={id} className='flex items-baseline gap-1.5'>
                      <dt><bdi>{name || t('relatedSubtables.untitledField')}</bdi></dt>
                      <dd><bdi>{total === null ? t('relatedSubtables.totalsNoNumbers')
                        : Number.isFinite(total) ? formatTotal.format(total) : t('relatedSubtables.totalsOverflow')}</bdi></dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </div>
        )}
        {moreRows}
      </div>
    );
  }

  return (
    <div
      style={style}
      className={cn(
        'relation-cell flex w-full gap-2 overflow-hidden',
        wrap ? 'flex-wrap whitespace-pre-wrap break-words' : 'flex-nowrap'
      )}
    >
      {noAccess ? (
        <div className={'text-text-secondary'}>No access</div>
      ) : (
        <>
          {displayedRowIds.map((rowId) => {
            const rowDoc = rows?.[rowId];

            if (!rowDoc) return null;
            return (
              <div
                key={rowId}
                onClick={async (e) => {
                  if (!relatedViewId) return;
                  e.stopPropagation();

                  try {
                    if (navigateToRow) {
                      navigateToRow(rowId, relatedViewId !== viewId ? relatedViewId : undefined);
                      return;
                    }

                    await navigateToView?.(relatedViewId);
                    // eslint-disable-next-line
                  } catch (e: any) {
                    notify.error(e.message);
                  }
                }}
                className={`min-w-fit overflow-hidden text-text-primary underline ${
                  relatedViewId ? 'cursor-pointer hover:text-text-action' : ''
                }`}
              >
                <RelationItemValue
                  field={relatedField}
                  fieldId={relatedFieldId}
                  onTextChange={handleRowTextChange}
                  rowDoc={rowDoc}
                  rowId={rowId}
                />
              </div>
            );
          })}
          {loading ? (
            <div aria-label={t('loading')} className='flex min-h-5 items-center' role='status'>
              <CircularProgress
                aria-hidden
                className='text-icon-secondary'
                data-testid='relation-cell-loading'
                size={14}
              />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function RelationItems(props: RelationItemsProps) {
  const relatedDatabaseId = useDatabaseIdFromField(props.fieldId);
  const context = useDatabaseContextOptional();

  if (context?.dataSource?.type === 'history') {
    return <HistoricalRelationItems {...props} context={context} relatedDatabaseId={relatedDatabaseId} />;
  }

  // Every local doc and async row result belongs to one immutable relation
  // target. A keyed implementation prevents a pending database-A load from
  // committing rows after the field has switched to database B.
  return <RelationItemsForDatabase key={relatedDatabaseId ?? ''} {...props} relatedDatabaseId={relatedDatabaseId} />;
}

function HistoricalRelationItems({
  cell,
  context,
  relatedDatabaseId,
  onTextChange,
  style,
  wrap,
}: RelationItemsProps & { context: DatabaseContextState; relatedDatabaseId?: string }) {
  const { t } = useTranslation();
  const database = context.databaseDoc.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database);
  const ids = cell.data instanceof Y.Array ? cell.data.toArray() : [];
  const isSameDatabase = database?.get(YjsDatabaseKey.id) === relatedDatabaseId;
  const primaryFieldId = database ? getPrimaryFieldId(database) : undefined;
  const primaryField = primaryFieldId ? database?.get(YjsDatabaseKey.fields)?.get(primaryFieldId) : undefined;
  const storedText = ids.join(', ');

  useEffect(() => onTextChange?.(storedText), [onTextChange, storedText]);

  return (
    <div className={cn('flex gap-1', wrap && 'flex-wrap')} style={style}>
      {ids.map((id) => {
        const doc = isSameDatabase ? context.rowMap?.[id] : undefined;

        return doc ? (
          <button key={id} type='button' className='text-left underline' onClick={() => context.navigateToRow?.(id)}>
            <RelationPrimaryValue rowDoc={doc} fieldId={primaryFieldId} field={primaryField} />
          </button>
        ) : (
          <span key={id} className='text-text-secondary' title={t('databaseHistory.relatedRowUnavailable', 'Related row is not included in this version.')}>
            {id}
          </span>
        );
      })}
    </div>
  );
}

export default RelationItems;
