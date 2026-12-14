import { ReactNode, useEffect, useId, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { useDatabaseContext } from '@/application/database-yjs';
import type { Row } from '@/application/database-yjs';
import { getStoredCellFieldType } from '@/application/database-yjs/cell.field-type';
import { FieldType } from '@/application/database-yjs/database.type';
import { parseSelectOptionTypeOptions } from '@/application/database-yjs/fields/select-option/parse';
import { parseCheckboxValue } from '@/application/database-yjs/fields/text/utils';
import { partitionNativeSubgroups } from '@/application/database-yjs/native-subgroups';
import type { NativeSubgroupField } from '@/application/database-yjs/native-subgroups';
import { createTimelineRowValuesStore } from '@/application/database-yjs/timeline-row-values-store';
import type { YDatabaseField, YDoc, YSharedRoot } from '@/application/types';
import { YjsDatabaseKey, YjsEditorKey } from '@/application/types';

import { ReactComponent as ArrowDownFilledIcon } from '@/assets/icons/arrow_down_filled.svg';
import { ReactComponent as ArrowRightFilledIcon } from '@/assets/icons/arrow_right_filled.svg';

const EMPTY_DOCS: Record<string, YDoc> = {};

export function readGallerySubgroupField(field?: YDatabaseField): NativeSubgroupField | null {
  const type = Number(field?.get(YjsDatabaseKey.type));

  if (type === FieldType.Checkbox) return { kind: 'checkbox' };
  if (!field || (type !== FieldType.SingleSelect && type !== FieldType.MultiSelect)) return null;

  const raw = parseSelectOptionTypeOptions(field)?.options;
  const options = Array.isArray(raw)
    ? raw.filter((entry) => typeof entry?.id === 'string' && typeof entry?.name === 'string')
    : [];

  return { kind: type === FieldType.SingleSelect ? 'singleSelect' : 'multiSelect', options };
}

export function GallerySubgroupCards({
  field, fieldId, hideEmpty, rows, renderCards, testIdPrefix = 'gallery', review,
}: {
  field: NativeSubgroupField;
  fieldId: string;
  hideEmpty: boolean;
  rows: Row[];
  testIdPrefix?: 'gallery' | 'list';
  renderCards: (rows: Row[], sectionId: string) => ReactNode;
  review?: {
    groupId: string;
    key: string;
    report: (groupId: string, key: string, projection: string | null) => void;
    projectRowIds?: (rows: Row[], sectionId: string) => string[];
  };
}) {
  const { t } = useTranslation();
  const { rowMap } = useDatabaseContext();
  const panelPrefix = useId();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const values = useNativeSubgroupValues(field.kind, fieldId, rows, rowMap);

  const sections = partitionNativeSubgroups(rows, field, values, hideEmpty);
  const projection = review
    ? JSON.stringify([...new Set(sections.flatMap((section) => {
        if (collapsed.has(section.id)) return [];
        return review.projectRowIds?.(section.rows, section.id) ?? section.rows.map(({ id }) => id);
      }))])
    : null;
  const { groupId, key: reviewKey, report } = review ?? {};

  useLayoutEffect(() => {
    if (groupId === undefined || reviewKey === undefined || !report || projection === null) return;
    report(groupId, reviewKey, projection);
    return () => report(groupId, reviewKey, null);
  }, [groupId, reviewKey, projection, report]);

  return (
    <>
      {sections.map((section, index) => {
        const expanded = !collapsed.has(section.id);
        const panelId = `${panelPrefix}-subgroup-${index}`;

        return (
          <div className='mt-2' data-testid={`${testIdPrefix}-subgroup-${section.id}`} key={section.id}>
            <h4 className='text-xs font-medium text-text-secondary'>
              <button
                aria-controls={panelId}
                aria-expanded={expanded}
                className='flex w-full items-center gap-1 rounded-md px-1 py-1 text-start hover:bg-fill-content-hover focus-visible:ring-1 focus-visible:ring-fill-theme-thick'
                onClick={() => setCollapsed((current) => {
                  const next = new Set(current);

                  if (next.has(section.id)) next.delete(section.id);
                  else next.add(section.id);
                  return next;
                })}
                type='button'
              >
                {expanded ? (
                  <ArrowDownFilledIcon aria-hidden='true' className='h-4 w-4 shrink-0' />
                ) : (
                  <ArrowRightFilledIcon aria-hidden='true' className='h-4 w-4 shrink-0 rtl:rotate-180' />
                )}
                <span className='min-w-0 truncate'>{section.label ?? t(`gallery.subgroups.${section.id}`)}</span>
              </button>
            </h4>
            <div hidden={!expanded} id={panelId}>
              {expanded ? renderCards(section.rows, section.id) : null}
            </div>
          </div>
        );
      })}
    </>
  );
}

/** Observe only supplied, authorized row documents; never start a loader. */
export function useNativeSubgroupValues(
  kind: NativeSubgroupField['kind'],
  fieldId: string,
  rows: readonly Row[],
  rowMap: Record<string, YDoc> | null | undefined
) {
  const store = useMemo(() => createTimelineRowValuesStore<boolean | string[] | null>((_, doc) => {
    if (!doc.share.has(YjsEditorKey.data_section)) return undefined;

    const root = doc.getMap(YjsEditorKey.data_section) as YSharedRoot;
    const row = root.get(YjsEditorKey.database_row);

    if (!row) return undefined;

    const cell = row.get(YjsDatabaseKey.cells)?.get(fieldId);
    const data = cell?.get(YjsDatabaseKey.data);
    const type = kind === 'checkbox' ? FieldType.Checkbox
      : kind === 'singleSelect' ? FieldType.SingleSelect : FieldType.MultiSelect;

    if (cell && getStoredCellFieldType(cell, type) !== type) return undefined;
    if (data == null || data === '') return null;
    if (kind !== 'checkbox') return typeof data === 'string' ? data.split(',').map((id) => id.trim()).filter(Boolean) : undefined;
    if (typeof data !== 'string' && typeof data !== 'boolean' && typeof data !== 'number') return undefined;
    if (parseCheckboxValue(data)) return true;

    return /^(no|false|0|unchecked|off)$/i.test(String(data).trim()) ? false : undefined;
  }), [kind, fieldId]);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const ids = useMemo(() => rows.map(({ id }) => id), [rows]);

  useEffect(() => () => store.dispose(), [store]);
  // Row membership comes from the caller's visible view, not the cache.
  useEffect(() => store.syncRows(ids, rowMap ?? EMPTY_DOCS), [ids, rowMap, store]);

  return snapshot.values;
}
