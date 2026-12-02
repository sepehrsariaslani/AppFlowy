import { useCallback, useSyncExternalStore } from 'react';
import * as Y from 'yjs';

import { useDatabaseContext, useDatabaseView, useSharedRoot } from '@/application/database-yjs/context';
import { executeDatabaseOperations } from '@/application/database-yjs/history';
import { DatabaseViewLayout, YjsDatabaseKey } from '@/application/types';
import type { YDatabaseLayoutSettings, YDatabaseListLayoutSetting, YDatabaseView } from '@/application/types';

type ListDisplayKey = YjsDatabaseKey.show_icon | YjsDatabaseKey.show_cover;

/** A missing value keeps the native List default. Malformed metadata is never overwritten. */
function readSetting(view: YDatabaseView | undefined, key: ListDisplayKey): { value: boolean; valid: boolean } {
  if (!view || Number(view.get(YjsDatabaseKey.layout)) !== DatabaseViewLayout.List) {
    return { value: true, valid: false };
  }
  const layouts = view.get(YjsDatabaseKey.layout_settings);
  if (layouts !== undefined && !(layouts instanceof Y.Map)) return { value: true, valid: false };
  const list = layouts?.get('4');
  if (list !== undefined && !(list instanceof Y.Map)) return { value: true, valid: false };
  const value = list?.get(key);
  if (value !== undefined && typeof value !== 'boolean') return { value: true, valid: false };
  return { value: value ?? true, valid: true };
}

/** Subscribe once per List or settings menu, not once per row. */
export function useListDisplaySettings() {
  const view = useDatabaseView();
  const root = useSharedRoot();
  const { readOnly, canWrite, dataSource } = useDatabaseContext();
  const subscribe = useCallback((notify: () => void) => {
    if (!view) return () => undefined;
    view.observeDeep(notify);
    return () => view.unobserveDeep(notify);
  }, [view]);
  const getSnapshot = useCallback(() => {
    const icon = readSetting(view, YjsDatabaseKey.show_icon);
    const cover = readSetting(view, YjsDatabaseKey.show_cover);
    // Each setting has three states: malformed, off, or on.
    const encode = ({ value, valid }: { value: boolean; valid: boolean }) => valid ? (value ? 2 : 1) : 0;
    return encode(icon) * 3 + encode(cover);
  }, [view]);
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const iconState = Math.floor(state / 3);
  const coverState = state % 3;
  const canEdit = !readOnly && canWrite !== false && dataSource?.type !== 'history';
  const editableIcon = iconState > 0 && canEdit;
  const editableCover = coverState > 0 && canEdit;

  const setSetting = useCallback((key: ListDisplayKey, value: boolean) => {
    if (!canEdit || !view || !readSetting(view, key).valid) return;
    executeDatabaseOperations(root, [() => {
      // A conversion may occur between opening the menu and activating it.
      if (!readSetting(view, key).valid) return;
      let layouts = view.get(YjsDatabaseKey.layout_settings);
      if (!layouts) {
        layouts = new Y.Map() as YDatabaseLayoutSettings;
        view.set(YjsDatabaseKey.layout_settings, layouts);
      }
      let list = layouts.get('4');
      if (!list) {
        list = new Y.Map() as YDatabaseListLayoutSetting;
        layouts.set('4', list);
      }
      list.set(key, value);
    }], 'updateListDisplaySetting');
  }, [canEdit, root, view]);

  const setShowIcon = useCallback((value: boolean) => setSetting(YjsDatabaseKey.show_icon, value), [setSetting]);
  const setShowCover = useCallback((value: boolean) => setSetting(YjsDatabaseKey.show_cover, value), [setSetting]);
  return {
    showIcon: iconState !== 1,
    showCover: coverState !== 1,
    editableIcon,
    editableCover,
    setShowIcon,
    setShowCover,
  };
}
