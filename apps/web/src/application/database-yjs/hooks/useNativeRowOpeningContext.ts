import { useMemo } from 'react';

import type { DatabaseContextState, NavigateToRowOptions } from '@/application/database-yjs/context';
import {
  type NativeRowOpeningLayout,
  parseOpenPagesIn,
  readNativeRowOpeningMode,
  readViewOpenPagesIn,
} from '@/application/database-yjs/open-pages-in';

/** The native preference is a fallback for same-view row opens, never a settings write. */
export function useNativeRowOpeningContext(context: DatabaseContextState, extra: unknown, layout: NativeRowOpeningLayout) {
  const { activeViewId, databaseDoc, dataSource, isDashboardWidget, isDocumentBlock, navigateToRow } = context;
  const enabled = dataSource?.type !== 'history' && !isDashboardWidget && !isDocumentBlock;
  const mode = useMemo(() => enabled ? readNativeRowOpeningMode(extra, layout) : null, [enabled, extra, layout]);

  return useMemo(() => {
    if (!mode || !activeViewId || !navigateToRow) return context;

    return {
      ...context,
      navigateToRow: (rowId: string, viewId?: string, options?: NavigateToRowOptions) => {
        const useNative = (!viewId || viewId === activeViewId) && !options?.openPagesIn &&
          options?.source !== 'drilldown' && !parseOpenPagesIn(readViewOpenPagesIn(databaseDoc, activeViewId));

        return navigateToRow(rowId, viewId, useNative ? { ...options, openPagesIn: mode } : options);
      },
    };
  }, [activeViewId, context, databaseDoc, mode, navigateToRow]);
}
