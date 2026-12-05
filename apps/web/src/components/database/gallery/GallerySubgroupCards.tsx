import { ReactNode, useEffect, useMemo, useSyncExternalStore } from 'react';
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
  field, fieldId, hideEmpty, rows, renderCards, testIdPrefix = 'gallery',
}: {
  field: NativeSubgroupField;
  fieldId: string;
  hideEmpty: boolean;
  rows: Row[];
  testIdPrefix?: 'gallery' | 'list';
  renderCards: (rows: Row[], sectionId: string) => ReactNode;
}) {
  const { t } = useTranslation();
  const { rowMap } = useDatabaseContext();
  const store = useMemo(() => createTimelineRowValuesStore<boolean | string[] | null>((_, doc) => {
    const root = doc.getMap(YjsEditorKey.data_section) as YSharedRoot;
    const cell = root.get(YjsEditorKey.database_row)?.get(YjsDatabaseKey.cells)?.get(fieldId);
    const data = cell?.get(YjsDatabaseKey.data);
    const type = field.kind === 'checkbox' ? FieldType.Checkbox
      : field.kind === 'singleSelect' ? FieldType.SingleSelect : FieldType.MultiSelect;

    if (cell && getStoredCellFieldType(cell, type) !== type) return undefined;
    if (data == null || data === '') return null;
    if (field.kind !== 'checkbox') return typeof data === 'string' ? data.split(',').map((id) => id.trim()).filter(Boolean) : undefined;
    if (typeof data !== 'string' && typeof data !== 'boolean' && typeof data !== 'number') return undefined;
    if (parseCheckboxValue(data)) return true;

    return /^(no|false|0|unchecked|off)$/i.test(String(data).trim()) ? false : undefined;
  }), [field.kind, fieldId]);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const ids = useMemo(() => rows.map(({ id }) => id), [rows]);

  useEffect(() => () => store.dispose(), [store]);
  // Observe only cached documents for the current primary group's visible page.
  useEffect(() => store.syncRows(ids, rowMap ?? EMPTY_DOCS), [ids, rowMap, store]);

  return (
    <>
      {partitionNativeSubgroups(rows, field, snapshot.values, hideEmpty).map((section) => (
        <div className='mt-2' data-testid={`${testIdPrefix}-subgroup-${section.id}`} key={section.id}>
          <h4 className='text-xs font-medium text-text-secondary'>{section.label ?? t(`gallery.subgroups.${section.id}`)}</h4>
          {renderCards(section.rows, section.id)}
        </div>
      ))}
    </>
  );
}
