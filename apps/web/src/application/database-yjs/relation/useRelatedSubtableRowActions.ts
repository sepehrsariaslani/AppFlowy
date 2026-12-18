import { useCallback, useEffect, useMemo, useRef } from 'react';

import type { DatabaseContextState, RelatedSubtableRowActions } from '@/application/database-yjs/context';
import { useUpdateRelationCell } from '@/application/database-yjs/dispatch/relation';
import { isRelatedSubtableIndependent, readRelatedSubtable } from '@/application/database-yjs/related-subtables';
import { getRelationRowIdsFromCell } from '@/application/database-yjs/relation/cell';
import { getLiveDatabaseRowIds } from '@/application/database-yjs/relation/row-orders';
import { assertSubtableRowAction } from '@/application/database-yjs/relation/validate-subtable-row';
import { waitForDatabaseRowHydration } from '@/application/database-yjs/row.hydration';
import { getRowKey } from '@/application/database-yjs/row_meta';
import { captureTokenSession, isTokenSessionCurrent } from '@/application/session/token';
import { AccessLevel, type YDatabase, type YDatabaseRow, type YDoc, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

/** Recheck both views and the live relation after asynchronous loading. */
export function useRelatedSubtableRowActions(
  context: DatabaseContextState, sourceRowId: string | undefined, fieldId: string,
  targetDoc: YDoc | null | undefined, targetViewId: string | null | undefined
): RelatedSubtableRowActions | undefined {
  const updateRelation = useUpdateRelationCell(sourceRowId || '', fieldId);
  const latest = useRef({ context, sourceRowId, fieldId, targetDoc, targetViewId, updateRelation });
  const mounted = useRef(true);

  latest.current = { context, sourceRowId, fieldId, targetDoc, targetViewId, updateRelation };
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const database = context.databaseDoc.getMap(E.data_section).get(E.database) as YDatabase | undefined;
  const field = database?.get(K.fields)?.get(fieldId);
  const mode: RelatedSubtableRowActions['mode'] = isRelatedSubtableIndependent(field) ? 'owned' : 'linked';
  const sourceViewId = context.activeViewId || context.databasePageId;

  const validate = useCallback(async (ids: string[]) => {
    const context = latest.current.context;
    const session = captureTokenSession();
    const sourceVersion = context.databaseDoc.version;
    const sourceRestore = context.databaseDoc.databaseRestoreId;
    const targetVersion = targetDoc?.version;
    const targetRestore = targetDoc?.databaseRestoreId;
    const current = () => {
      const now = latest.current;

      if (!mounted.current || !sourceRowId || !targetDoc || !targetViewId || !context.workspaceId ||
          !context.loadViewMeta || !context.createRow || now.context.databaseDoc !== context.databaseDoc ||
          now.context.workspaceId !== context.workspaceId ||
          (now.context.activeViewId || now.context.databasePageId) !== sourceViewId ||
          now.sourceRowId !== sourceRowId || now.fieldId !== fieldId || now.targetDoc !== targetDoc ||
          now.targetViewId !== targetViewId || now.context.canWrite !== true || now.context.readOnly ||
          now.context.dataSource?.type === 'history' || now.context.isDashboardWidget ||
          now.context.isDocumentBlock || now.context.templateEditingRowId ||
          context.databaseDoc.version !== sourceVersion || context.databaseDoc.databaseRestoreId !== sourceRestore ||
          targetDoc.version !== targetVersion || targetDoc.databaseRestoreId !== targetRestore || !isTokenSessionCurrent(session)) {
        throw new Error('Related table is no longer writable');
      }
    };

    current();
    if (!sourceRowId || !targetDoc || !targetViewId || !context.loadViewMeta || !context.createRow || !ids.length) {
      throw new Error('Related table is unavailable');
    }

    const target = targetDoc.getMap(E.data_section).get(E.database) as YDatabase | undefined;
    const live = target && getLiveDatabaseRowIds(target);

    if (!live || ids.some((id) => !live.includes(id))) throw new Error('Related row is unavailable');
    const checkAccess = async () => {
      const [sourceMeta, targetMeta] = await Promise.all([
        context.loadViewMeta!(sourceViewId, undefined, { authoritative: true }),
        context.loadViewMeta!(targetViewId, undefined, { authoritative: true }),
      ]);

      current();
      for (const [meta, viewId] of [[sourceMeta, sourceViewId], [targetMeta, targetViewId]] as const) {
        if (!meta || meta.view_id !== viewId || meta.is_locked ||
            (meta.workspace_id && meta.workspace_id !== context.workspaceId) ||
            (meta.access_level ?? AccessLevel.ReadOnly) < AccessLevel.ReadAndWrite) {
          throw new Error('Related table access changed');
        }
      }
    };

    await checkAccess();
    let sourceRow = context.rowMap?.[sourceRowId];

    if (!sourceRow && context.ensureRow) sourceRow = (await context.ensureRow(sourceRowId)) ?? undefined;
    const hydratedSource = sourceRow && await waitForDatabaseRowHydration(sourceRow);
    const targetRows = await Promise.all(ids.map(async (id) => {
      const doc = await context.createRow!(getRowKey(targetDoc.guid, id));

      return await waitForDatabaseRowHydration(doc);
    }));

    await checkAccess();
    if (!hydratedSource || targetRows.some((doc) => !doc)) throw new Error('Related row is unavailable');
    ids.forEach((rowId, index) => assertSubtableRowAction({
      sourceDoc: context.databaseDoc, sourceRowDoc: hydratedSource, sourceRowId, fieldId,
      targetDoc, targetRowDoc: targetRows[index]!, rowId, mode,
    }));
  }, [fieldId, mode, sourceRowId, sourceViewId, targetDoc, targetViewId]);

  const unlink = useCallback(async (id: string) => {
    if (mode !== 'linked' || !sourceRowId) throw new Error('Only shared links can be removed');
    await validate([id]);
    await latest.current.updateRelation({ removedRowIds: [id] });
    const rowDoc = latest.current.context.rowMap?.[sourceRowId] ?? await latest.current.context.ensureRow?.(sourceRowId);
    const row = rowDoc?.getMap(E.data_section).get(E.database_row) as YDatabaseRow | undefined;

    if (!row || getRelationRowIdsFromCell(row.get(K.cells)?.get(fieldId)).includes(id)) {
      throw new Error('The related link could not be removed');
    }
  }, [fieldId, mode, sourceRowId, validate]);

  const actions = useMemo(() => ({ mode, validate, unlink }), [mode, validate, unlink]);

  if (!sourceRowId || !targetDoc || !targetViewId || !readRelatedSubtable(field)) return undefined;
  return actions;
}
