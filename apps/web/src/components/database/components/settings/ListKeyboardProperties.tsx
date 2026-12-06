import { useCallback, useRef } from 'react';

import { useDatabase, useDatabaseContext, useDatabaseViewId, useSharedRoot } from '@/application/database-yjs/context';
import { executeDatabaseOperations } from '@/application/database-yjs/history';
import { moveListProperty } from '@/application/database-yjs/list-property-order';
import { DatabaseViewLayout, YjsDatabaseKey } from '@/application/types';

import Properties from './Properties';

export default function ListKeyboardProperties() {
  const context = useDatabaseContext();
  const database = useDatabase();
  const viewId = useDatabaseViewId();
  const view = viewId ? database?.get(YjsDatabaseKey.views)?.get(viewId) : undefined;
  const root = useSharedRoot();
  const scope = useRef({ context, view });

  scope.current = { context, view };
  const canOrder = context.canWrite === true && !context.readOnly && context.dataSource?.type !== 'history' &&
    Boolean(view && Number(view.get(YjsDatabaseKey.layout)) === DatabaseViewLayout.List);
  const move = useCallback((id: string, direction: -1 | 1) => {
    const current = scope.current;

    if (!canOrder || current.view !== view || current.context.databaseDoc !== context.databaseDoc ||
        current.context.activeViewId !== context.activeViewId || current.context.workspaceId !== context.workspaceId ||
        current.context.readOnly || current.context.canWrite !== true || current.context.dataSource?.type === 'history') return;
    executeDatabaseOperations(root, [() => { moveListProperty(view, database, id, direction); }], 'reorderListProperty');
  }, [canOrder, context, database, root, view]);

  return <Properties searchable onKeyboardMove={canOrder ? move : undefined} />;
}
