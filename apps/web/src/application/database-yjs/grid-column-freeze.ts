import { defaultRangeExtractor, type Range } from '@tanstack/react-virtual';
import { useCallback, useEffect, useState } from 'react';
import * as Y from 'yjs';

import { useDatabaseFields, useDatabaseView, useReadOnly, useSharedRoot } from '@/application/database-yjs/context';
import { executeDatabaseOperations } from '@/application/database-yjs/history';
import {
  YjsDatabaseKey,
  type YDatabaseGridLayoutSetting,
  type YDatabaseLayoutSettings,
  type YDatabaseView,
} from '@/application/types';

export const GRID_LAYOUT_SETTINGS_ID = '0';

export function readFrozenGridColumnId(view: YDatabaseView | undefined): string | undefined {
  const value = view
    ?.get(YjsDatabaseKey.layout_settings)
    ?.get(GRID_LAYOUT_SETTINGS_ID)
    ?.get(YjsDatabaseKey.frozen_column_id);

  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** Freeze through the selected visible field, retaining every other grid setting. */
export function writeFrozenGridColumnId(view: YDatabaseView, fieldId?: string): boolean {
  const current = readFrozenGridColumnId(view);

  if (current === fieldId) return false;

  let layouts = view.get(YjsDatabaseKey.layout_settings);

  if (!layouts) {
    if (!fieldId) return false;
    layouts = new Y.Map() as YDatabaseLayoutSettings;
    view.set(YjsDatabaseKey.layout_settings, layouts);
  }

  let setting = layouts.get(GRID_LAYOUT_SETTINGS_ID);

  if (!setting) {
    if (!fieldId) return false;
    setting = new Y.Map() as YDatabaseGridLayoutSetting;
    layouts.set(GRID_LAYOUT_SETTINGS_ID, setting);
  }

  if (!(setting instanceof Y.Map)) return false;

  if (fieldId) setting.set(YjsDatabaseKey.frozen_column_id, fieldId);
  else setting.delete(YjsDatabaseKey.frozen_column_id);

  return true;
}

export function getFrozenColumnIndex(columns: ReadonlyArray<{ fieldId?: string }>, frozenFieldId?: string): number {
  if (!frozenFieldId) return -1;

  return columns.findIndex((column) => column.fieldId === frozenFieldId);
}

/** Include frozen items in the horizontal virtual range while preserving gaps between disjoint ranges. */
export function createFrozenColumnRangeExtractor(frozenColumnIndex: number) {
  return (range: Range): number[] => {
    const visibleIndexes = defaultRangeExtractor(range);

    if (!Number.isSafeInteger(frozenColumnIndex) || frozenColumnIndex < 0 || range.count <= 0) {
      return visibleIndexes;
    }

    const lastFrozenIndex = Math.min(frozenColumnIndex, range.count - 1);
    const indexes = new Set(visibleIndexes);

    for (let index = 0; index <= lastFrozenIndex; index += 1) indexes.add(index);

    return [...indexes].sort((a, b) => a - b);
  };
}

export function useFrozenGridColumnId(): string | undefined {
  const view = useDatabaseView();
  const [fieldId, setFieldId] = useState(() => readFrozenGridColumnId(view));

  useEffect(() => {
    if (!view) {
      setFieldId(undefined);
      return;
    }

    const refresh = () => setFieldId(readFrozenGridColumnId(view));

    refresh();
    view.observeDeep(refresh);
    return () => view.unobserveDeep(refresh);
  }, [view]);

  return fieldId;
}

export function useSetFrozenGridColumnDispatch(): (fieldId?: string) => void {
  const view = useDatabaseView();
  const fields = useDatabaseFields();
  const sharedRoot = useSharedRoot();
  const readOnly = useReadOnly();

  return useCallback(
    (fieldId?: string) => {
      if (readOnly || !view || (fieldId && !fields?.has(fieldId))) return;

      executeDatabaseOperations(sharedRoot, [() => writeFrozenGridColumnId(view, fieldId)], 'setFrozenGridColumn', {
        type: 'database.grid.freeze-column',
      });
    },
    [fields, readOnly, sharedRoot, view]
  );
}
