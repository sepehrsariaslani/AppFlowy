import { useCallback } from 'react';

import { useDatabaseContext, useDatabaseViewId, useReadOnly, useSharedRoot } from '@/application/database-yjs/context';
import { executeDatabaseOperations } from '@/application/database-yjs/history';
import { applyTimelineColumnAction, type TimelineColumnAction } from '@/application/database-yjs/timeline-layout';
import { UIVariant, YjsDatabaseKey, YjsEditorKey } from '@/application/types';

export function useTimelineTableColumnAction() {
  const viewId = useDatabaseViewId();
  const readOnly = useReadOnly();
  const { canWrite, dataSource, variant } = useDatabaseContext();
  const root = useSharedRoot();

  return useCallback((action: TimelineColumnAction) => {
    if (readOnly || canWrite === false || dataSource?.type === 'history' || variant === UIVariant.Publish) return;
    const database = root.get(YjsEditorKey.database);
    const view = database?.get(YjsDatabaseKey.views)?.get(viewId);
    const fields = database?.get(YjsDatabaseKey.fields);
    if (!view || !fields) return;

    executeDatabaseOperations(root, [() => {
      applyTimelineColumnAction(view, (id) => {
        const field = fields.get(id);
        return Boolean(field) && field?.get(YjsDatabaseKey.is_primary) !== true;
      }, action);
    }], 'updateTimelineSetting');
  }, [canWrite, dataSource?.type, readOnly, root, variant, viewId]);
}
