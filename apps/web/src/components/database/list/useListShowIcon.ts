import { useCallback, useSyncExternalStore } from 'react';
import * as Y from 'yjs';

import { useDatabaseContext, useDatabaseView, useSharedRoot } from '@/application/database-yjs/context';
import { executeDatabaseOperations } from '@/application/database-yjs/history';
import { DatabaseViewLayout, YjsDatabaseKey } from '@/application/types';
import type { YDatabaseLayoutSettings, YDatabaseListLayoutSetting, YDatabaseView } from '@/application/types';

/**
 * The native List's `layout_settings[4].show_icon`. A missing value retains
 * the existing default. Malformed metadata is never replaced on write.
 */
function readShowIcon(view?: YDatabaseView): { showIcon: boolean; valid: boolean } {
  if (!view || Number(view.get(YjsDatabaseKey.layout)) !== DatabaseViewLayout.List) {
    return { showIcon: true, valid: false };
  }

  const layouts = view.get(YjsDatabaseKey.layout_settings);
  if (layouts !== undefined && !(layouts instanceof Y.Map)) return { showIcon: true, valid: false };
  const list = layouts?.get('4');
  if (list !== undefined && !(list instanceof Y.Map)) return { showIcon: true, valid: false };
  const value = list?.get(YjsDatabaseKey.show_icon);
  if (value !== undefined && typeof value !== 'boolean') return { showIcon: true, valid: false };
  return { showIcon: value ?? true, valid: true };
}

/** Subscribe once per List or settings menu, not once per row. */
export function useListShowIcon() {
  const view = useDatabaseView();
  const root = useSharedRoot();
  const { readOnly, canWrite, dataSource } = useDatabaseContext();
  const subscribe = useCallback((notify: () => void) => {
    if (!view) return () => undefined;
    view.observeDeep(notify);
    return () => view.unobserveDeep(notify);
  }, [view]);
  const getSnapshot = useCallback(() => {
    const { showIcon, valid } = readShowIcon(view);
    return valid ? (showIcon ? 1 : 0) : -1;
  }, [view]);
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const editable = state >= 0 && !readOnly && canWrite !== false && dataSource?.type !== 'history';

  const setShowIcon = useCallback((showIcon: boolean) => {
    if (!editable || !view || !readShowIcon(view).valid) return;
    executeDatabaseOperations(root, [() => {
      // A conversion may occur between opening the menu and activating it.
      if (!readShowIcon(view).valid) return;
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
      list.set(YjsDatabaseKey.show_icon, showIcon);
    }], 'updateListShowIcon');
  }, [editable, root, view]);

  return { showIcon: state !== 0, editable, setShowIcon };
}
