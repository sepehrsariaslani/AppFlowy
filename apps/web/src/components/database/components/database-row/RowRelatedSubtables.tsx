import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import * as Y from 'yjs';

import { FieldType, useCellSelector, useDatabaseContext, useDatabaseSelector, useFieldSelector } from '@/application/database-yjs';
import type { RelationCell } from '@/application/database-yjs/cell.type';
import { generateUUID } from '@/application/database-yjs/const';
import type { DatabaseLocalSubtableContext } from '@/application/database-yjs/context';
import { useUpdateRelationCell } from '@/application/database-yjs/dispatch/relation';
import { parseRelationTypeOption } from '@/application/database-yjs/fields/relation/parse';
import { runDatabaseAction, runDatabaseRowAction } from '@/application/database-yjs/history';
import {
  filterRelatedSubtableIds,
  getRelatedSubtableSnapshot,
  isRelatedSubtableIndependent,
  readRelatedSubtable,
  readRelatedSubtableFields,
  readRelatedSubtableValue,
  relatedSubtableValueKey,
  writeRelatedSubtableField,
} from '@/application/database-yjs/related-subtables';
import { getRelationRowIdsFromCell, normalizeRelationRowIds } from '@/application/database-yjs/relation/cell';
import { useRelatedSubtableRowActions } from '@/application/database-yjs/relation/useRelatedSubtableRowActions';
import { AccessLevel, type YDatabase, type YDatabaseCell, type YDoc, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';
import { Database } from '@/components/database';
import RelationCellMenu from '@/components/database/components/cell/relation/RelationCellMenu';
import { Button } from '@/components/ui/button';

type LoadedTarget = {
  databaseId: string;
  databaseDoc: YDoc;
  baseViewId: string;
  name: string;
  canWrite: boolean;
};

function relationRowIds(cell?: RelationCell): string[] {
  return cell?.data instanceof Y.Array ? normalizeRelationRowIds(cell.data.toArray()) : [];
}

function RelatedSubtableSection({ rowId, fieldId }: { rowId: string; fieldId: string }) {
  const { t } = useTranslation();
  const context = useDatabaseContext();
  const { canWrite: ownerCanWrite, readOnly, getViewIdFromDatabaseId, loadView, loadViewMeta, workspaceId, bindViewSync, scheduleDeferredCleanup, rowMap, ensureRow, navigateToView } = context;
  const { field } = useFieldSelector(fieldId);
  const targetDatabaseId = readRelatedSubtable(field);
  const independentRows = isRelatedSubtableIndependent(field);
  const cell = useCellSelector({ rowId, fieldId }) as RelationCell | undefined;
  const relationData = cell?.data;
  const [rowIds, setRowIds] = useState(() => relationRowIds(cell));
  const [loadedTarget, setLoadedTarget] = useState<LoadedTarget | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [activeViewId, setActiveViewId] = useState('');
  const [writableViewId, setWritableViewId] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingFieldId, setEditingFieldId] = useState<string>();
  const labelId = useId();
  const relationOption = field ? parseRelationTypeOption(field) : undefined;
  const updateRelationCell = useUpdateRelationCell(rowId, fieldId,
    relationOption?.is_two_way ? undefined : relationOption);
  const localFields = readRelatedSubtableFields(field);

  const getOwnerCell = useCallback(() => {
    const sourceRow = rowMap?.[rowId]?.getMap(E.data_section).get(E.database_row);
    const sourceCells = (sourceRow as Y.Map<unknown> | undefined)?.get(K.cells) as Y.Map<unknown> | undefined;

    return sourceCells?.get(fieldId) as Y.Map<unknown> | undefined;
  }, [fieldId, rowId, rowMap]);

  const createLocalField = useCallback((name: string) => {
    const actual = context.databaseDoc.getMap(E.data_section).get(E.database)?.get(K.fields)?.get(fieldId);

    if (!actual || !ownerCanWrite || readOnly || readRelatedSubtable(actual) !== targetDatabaseId) return;

    const id = `local-${generateUUID()}`;

    runDatabaseAction(context.databaseDoc, { type: 'relation.subtable-local-field.create', fieldId, policy: 'skip' }, () => {
      writeRelatedSubtableField(actual, { id, name, fieldType: FieldType.RichText, createdAt: Date.now() });
    });
    return id;
  }, [context.databaseDoc, fieldId, ownerCanWrite, readOnly, targetDatabaseId]);

  const updateLocalField = useCallback((localFieldId: string, name: string) => {
    const actual = context.databaseDoc.getMap(E.data_section).get(E.database)?.get(K.fields)?.get(fieldId);

    if (!actual || !ownerCanWrite || readOnly || readRelatedSubtable(actual) !== targetDatabaseId) return;

    const current = readRelatedSubtableFields(actual).find((item) => item.id === localFieldId);

    if (!current) return;

    runDatabaseAction(context.databaseDoc, { type: 'relation.subtable-local-field.rename', fieldId, policy: 'skip' }, () => {
      writeRelatedSubtableField(actual, { ...current, name: name.trim() || current.name });
    });
  }, [context.databaseDoc, fieldId, ownerCanWrite, readOnly, targetDatabaseId]);

  const updateLocalValue = useCallback(async (childRowId: string, localFieldId: string, value: string) => {
    try {
      const actual = context.databaseDoc.getMap(E.data_section).get(E.database)?.get(K.fields)?.get(fieldId);

      if (!actual || !ownerCanWrite || readOnly || readRelatedSubtable(actual) !== targetDatabaseId ||
        !readRelatedSubtableFields(actual).some((item) => item.id === localFieldId)) return;

      let sourceDoc = rowMap?.[rowId];

      if (!sourceDoc && ensureRow) {
        const ensured = await ensureRow(rowId);

        if (ensured) sourceDoc = ensured;
      }

      if (!sourceDoc) return;

      const sourceRow = sourceDoc.getMap(E.data_section).get(E.database_row) as Y.Map<unknown> | undefined;
      const sourceCells = sourceRow?.get(K.cells) as Y.Map<unknown> | undefined;
      const ownerCell = sourceCells?.get(fieldId) as Y.Map<unknown> | undefined;
      const linkedRows = ownerCell?.get(K.data);

      if (!(ownerCell instanceof Y.Map) || !(linkedRows instanceof Y.Array) ||
        !normalizeRelationRowIds(linkedRows.toArray()).includes(childRowId)) return;

      const key = relatedSubtableValueKey(childRowId, localFieldId);

      if (ownerCell.get(key) === value) return;

      runDatabaseRowAction(sourceDoc, { type: 'relation.subtable-local-value', rowId, fieldId, fieldType: FieldType.Relation }, () => {
        ownerCell.set(key, value);
      });
    } catch {
      toast.error(t('relatedSubtables.localValueFailed'));
    }
  }, [context.databaseDoc, ensureRow, fieldId, ownerCanWrite, readOnly, rowId, rowMap, t, targetDatabaseId]);

  const localSubtable = useMemo<DatabaseLocalSubtableContext>(() => ({
    fields: localFields,
    canWrite: ownerCanWrite === true && !readOnly,
    editingFieldId,
    setEditingFieldId,
    createField: createLocalField,
    updateField: updateLocalField,
    getValue: (childRowId, localFieldId) => readRelatedSubtableValue(getOwnerCell(), childRowId, localFieldId),
    updateValue: updateLocalValue,
  }), [createLocalField, editingFieldId, getOwnerCell, localFields, ownerCanWrite, readOnly,
    updateLocalField, updateLocalValue]);

  const updateRowIds = useCallback(() => {
    const next = relationData instanceof Y.Array ? normalizeRelationRowIds(relationData.toArray()) : [];

    setRowIds((current) => current.length === next.length && current.every((id, index) => id === next[index])
      ? current
      : next);
  }, [relationData]);

  useEffect(() => {
    updateRowIds();
    if (!(relationData instanceof Y.Array)) return;
    relationData.observe(updateRowIds);
    return () => relationData.unobserve(updateRowIds);
  }, [relationData, updateRowIds]);

  useEffect(() => {
    setLoadedTarget(null);
    setFailed(false);
    if (!targetDatabaseId) {
      setLoading(false);
      return;
    }

    if (!getViewIdFromDatabaseId || !loadView) {
      setLoading(false);
      setFailed(true);
      return;
    }

    let cancelled = false;
    const getTargetViewId = getViewIdFromDatabaseId;
    const loadTargetView = loadView;

    setLoading(true);

    void (async () => {
      try {
        const baseViewId = await getTargetViewId(targetDatabaseId);

        if (!baseViewId) throw new Error('Related database view is unavailable');

        const [databaseDoc, viewMeta] = await Promise.all([
          loadTargetView(baseViewId, false, false, {
            databaseId: targetDatabaseId,
            databaseMetadataOnly: true,
          }),
          loadViewMeta
            ? loadViewMeta(baseViewId, undefined, { authoritative: true }).catch(() => null)
            : Promise.resolve(null),
        ]);

        if (cancelled) return;

        const database = databaseDoc?.getMap(E.data_section).get(E.database) as YDatabase | undefined;

        if (!databaseDoc || database?.get(K.id) !== targetDatabaseId) {
          throw new Error('Related database is unavailable');
        }

        const canWrite = Boolean(
          ownerCanWrite === true && !readOnly &&
          viewMeta?.view_id === baseViewId && (!viewMeta.workspace_id || viewMeta.workspace_id === workspaceId) && !viewMeta.is_locked &&
          (viewMeta.access_level ?? AccessLevel.ReadOnly) >= AccessLevel.ReadAndWrite
        );
        const loaded: LoadedTarget = {
          databaseId: targetDatabaseId,
          databaseDoc,
          baseViewId,
          name: viewMeta?.name || field?.get(K.name) || t('relatedSubtables.title'),
          canWrite,
        };

        setLoadedTarget(loaded);
        setActiveViewId(baseViewId);
        setWritableViewId(canWrite ? baseViewId : '');
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ownerCanWrite, getViewIdFromDatabaseId, loadView, loadViewMeta,
    readOnly, workspaceId, field, targetDatabaseId, t]);

  useEffect(() => {
    if (!loadedTarget || loadedTarget.databaseId !== targetDatabaseId || !bindViewSync) return;
    const doc = loadedTarget.databaseDoc;

    if (!scheduleDeferredCleanup) {
      bindViewSync(doc);
      return;
    }

    const wasBound = (doc as YDoc & { _syncBound?: boolean })._syncBound === true;
    const binding = bindViewSync(doc, { retain: true });

    if (!binding || (!wasBound && (doc as YDoc & { _syncBound?: boolean })._syncBound)) return;
    return () => scheduleDeferredCleanup?.(binding.doc.guid);
  }, [bindViewSync, scheduleDeferredCleanup, loadedTarget, targetDatabaseId]);

  useEffect(() => {
    if (!activeViewId || !loadedTarget) return;
    let cancelled = false;

    setWritableViewId('');
    void loadViewMeta?.(activeViewId, undefined, { authoritative: true }).then((view) => {
      if (!cancelled && loadedTarget.canWrite && view?.view_id === activeViewId && !view.is_locked &&
        (!view.workspace_id || view.workspace_id === workspaceId) &&
        (view.access_level ?? AccessLevel.ReadOnly) >= AccessLevel.ReadAndWrite) setWritableViewId(activeViewId);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [activeViewId, loadViewMeta, workspaceId, loadedTarget]);

  const onRowCreated = useCallback(async (createdRowId: string) => {
    if (!targetDatabaseId || readRelatedSubtable(field) !== targetDatabaseId || !ownerCanWrite || readOnly) {
      toast.error(t('relatedSubtables.createdWithoutLink'));
      throw new Error('Related row was created but could not be linked');
    }

    try {
      await updateRelationCell({ insertedRowIds: [createdRowId] });
      let sourceDoc = rowMap?.[rowId];

      if (!sourceDoc && ensureRow) {
        const ensured = await ensureRow(rowId);

        if (ensured) sourceDoc = ensured;
      }

      const sourceRow = sourceDoc?.getMap(E.data_section).get(E.database_row);
      const sourceCells = (sourceRow as Y.Map<unknown> | undefined)?.get(K.cells) as Y.Map<unknown> | undefined;
      const sourceCell = sourceCells?.get(fieldId) as YDatabaseCell | undefined;
      const linked = getRelationRowIdsFromCell(sourceCell);

      if (!linked.includes(createdRowId)) throw new Error('Related row was created but could not be linked');
    } catch {
      toast.error(t('relatedSubtables.createdWithoutLink'));
      throw new Error('Related row was created but could not be linked');
    }
  }, [ownerCanWrite, readOnly, rowMap, ensureRow, field, fieldId, rowId, t, targetDatabaseId, updateRelationCell]);

  const scope = useMemo(() => ({
    rowIds,
    scopeKey: JSON.stringify([rowId, fieldId, targetDatabaseId, rowIds]),
  }), [fieldId, rowId, rowIds, targetDatabaseId]);

  const childRowOwner = useMemo(() => {
    const sourceDatabase = context.databaseDoc?.getMap(E.data_section).get(E.database) as YDatabase | undefined;
    const databaseId = sourceDatabase?.get(K.id);

    if (!independentRows || !relationOption?.is_two_way || !relationOption.reciprocal_field_id || !databaseId) return undefined;
    return { rowId, databaseId, relationFieldId: relationOption.reciprocal_field_id, reciprocalFieldId: fieldId };
  }, [context.databaseDoc, fieldId, independentRows, relationOption?.is_two_way, relationOption?.reciprocal_field_id, rowId]);

  const targetIsCurrent = loadedTarget?.databaseId === targetDatabaseId;
  const selectedViewId = targetIsCurrent && activeViewId ? activeViewId : loadedTarget?.baseViewId ?? '';
  const rowActions = useRelatedSubtableRowActions(
    context, rowId, fieldId, targetIsCurrent ? loadedTarget?.databaseDoc : undefined, selectedViewId
  );

  if (!targetDatabaseId) return null;

  const canWrite = Boolean(targetIsCurrent && loadedTarget?.canWrite && writableViewId === selectedViewId && rowActions);

  return (
    <section aria-labelledby={labelId} className='my-6 min-w-0'
      data-testid='row-related-subtable'>
      <h3 id={labelId} className='mb-3 break-words text-base font-semibold'>
        <bdi>{field?.get(K.name) || t('relatedSubtables.title')}</bdi>
      </h3>
      {targetIsCurrent && loadedTarget && selectedViewId ? (
        <>
          {canWrite && !independentRows && (
            <div className='relative mb-3 w-fit'>
              <Button type='button' size='sm' variant='outline' onClick={() => setAdding(true)}>
                {t('relatedSubtables.addRow')}
              </Button>
              {adding && <RelationCellMenu cell={cell} fieldId={fieldId} rowId={rowId} open={adding}
                onOpenChange={setAdding} subtable />}
            </div>
          )}
          <Database
            {...context}
            doc={loadedTarget.databaseDoc}
            databasePageId={loadedTarget.baseViewId}
            activeViewId={selectedViewId}
            databaseName={loadedTarget.name}
            rowIdScope={scope}
            relatedSubtableRowActions={rowActions}
            onRowCreated={canWrite ? onRowCreated : undefined}
            childRowOwner={canWrite ? childRowOwner : undefined}
            localSubtable={localSubtable}
            compactSubtable={independentRows}
            readOnly={!canWrite}
            canWrite={canWrite}
            canShare={false}
            canComment={canWrite && Boolean(context.canComment)}
            isDocumentBlock={false}
            embeddedHeight={undefined}
            paddingStart={0}
            paddingEnd={0}
            showActions
            onChangeView={(viewId) => { setWritableViewId(''); setActiveViewId(viewId); }}
            onViewAdded={(viewId) => { setWritableViewId(''); setActiveViewId(viewId); }}
            onOpenRowPage={(childRowId) => navigateToView?.(loadedTarget.baseViewId, childRowId)}
            openRowInHostPeek={undefined}
          />
        </>
      ) : loading ? (
        <p role='status' className='py-6 text-center text-sm text-text-secondary'>{t('loading')}</p>
      ) : failed ? (
        <p role='alert' className='py-6 text-center text-sm text-text-secondary'>{t('relatedSubtables.targetUnavailable')}</p>
      ) : null}
    </section>
  );
}

export function RowRelatedSubtableTab({ rowId, fieldId }: { rowId: string; fieldId: string }) {
  return <RelatedSubtableSection key={`${rowId}:${fieldId}`} rowId={rowId} fieldId={fieldId} />;
}

export default function RowRelatedSubtables({ rowId, fieldIds }: { rowId: string; fieldIds?: string[] }) {
  const context = useDatabaseContext();
  const snapshot = useDatabaseSelector(getRelatedSubtableSnapshot);
  const label = useId();
  const { t } = useTranslation();
  const ids = filterRelatedSubtableIds(JSON.parse(snapshot) as string[], fieldIds);

  if (!ids.length || context.dataSource?.type === 'history' || context.templateEditingRowId ||
      context.isDashboardWidget || !context.workspaceId || !context.getViewIdFromDatabaseId) return null;

  return (
    <section aria-labelledby={label} data-testid='row-related-subtables' className='min-w-0'>
      <h2 id={label} className='sr-only'>{t('relatedSubtables.title')}</h2>
      {ids.map((fieldId) => <RelatedSubtableSection key={`${rowId}:${fieldId}`} fieldId={fieldId} rowId={rowId} />)}
    </section>
  );
}
