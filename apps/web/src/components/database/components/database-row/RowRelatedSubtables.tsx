import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import * as Y from 'yjs';

import { FieldType, useCellSelector, useDatabaseContext, useDatabaseSelector, useFieldSelector } from '@/application/database-yjs';
import type { RelationCell } from '@/application/database-yjs/cell.type';
import { useUpdateRelationCell } from '@/application/database-yjs/dispatch/relation';
import { parseRelationTypeOption } from '@/application/database-yjs/fields/relation/parse';
import { runDatabaseAction, runDatabaseRowAction } from '@/application/database-yjs/history';
import {
  getRelatedSubtableSnapshot,
  readRelatedSubtable,
  readRelatedSubtableFields,
  readRelatedSubtableValue,
  relatedSubtableValueKey,
  writeRelatedSubtableField,
} from '@/application/database-yjs/related-subtables';
import type { DatabaseLocalSubtableContext } from '@/application/database-yjs/context';
import { generateUUID } from '@/application/database-yjs/const';
import { AccessLevel, type YDatabase, type YDoc, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';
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
  return cell?.data instanceof Y.Array ? cell.data.toArray() : [];
}

function RelatedSubtableSection({ rowId, fieldId }: { rowId: string; fieldId: string }) {
  const { t } = useTranslation();
  const context = useDatabaseContext();
  const { field, clock: fieldClock } = useFieldSelector(fieldId);
  const targetDatabaseId = readRelatedSubtable(field);
  const cell = useCellSelector({ rowId, fieldId }) as RelationCell | undefined;
  const relationData = cell?.data;
  const [rowIds, setRowIds] = useState(() => relationRowIds(cell));
  const [loadedTarget, setLoadedTarget] = useState<LoadedTarget | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [activeViewId, setActiveViewId] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingFieldId, setEditingFieldId] = useState<string>();
  const labelId = useId();
  const relationOption = field ? parseRelationTypeOption(field) : undefined;
  const updateRelationCell = useUpdateRelationCell(rowId, fieldId,
    relationOption?.is_two_way ? undefined : relationOption);
  const localFields = useMemo(() => readRelatedSubtableFields(field), [field, fieldClock]);

  const getOwnerCell = useCallback(() => {
    const sourceRow = context.rowMap?.[rowId]?.getMap(E.data_section).get(E.database_row);
    const sourceCells = (sourceRow as Y.Map<unknown> | undefined)?.get(K.cells) as Y.Map<unknown> | undefined;

    return sourceCells?.get(fieldId) as Y.Map<unknown> | undefined;
  }, [context.rowMap, fieldId, rowId]);

  const createLocalField = useCallback((name: string) => {
    const actual = context.databaseDoc.getMap(E.data_section).get(E.database)?.get(K.fields)?.get(fieldId);

    if (!actual || !context.canWrite || context.readOnly || readRelatedSubtable(actual) !== targetDatabaseId) return;

    const id = `local-${generateUUID()}`;

    runDatabaseAction(context.databaseDoc, { type: 'relation.subtable-local-field.create', fieldId, policy: 'skip' }, () => {
      writeRelatedSubtableField(actual, { id, name, fieldType: FieldType.RichText, createdAt: Date.now() });
    });
    return id;
  }, [context.canWrite, context.databaseDoc, context.readOnly, fieldId, targetDatabaseId]);

  const updateLocalField = useCallback((localFieldId: string, name: string) => {
    const actual = context.databaseDoc.getMap(E.data_section).get(E.database)?.get(K.fields)?.get(fieldId);

    if (!actual || !context.canWrite || context.readOnly || readRelatedSubtable(actual) !== targetDatabaseId) return;

    const current = readRelatedSubtableFields(actual).find((item) => item.id === localFieldId);

    if (!current) return;

    runDatabaseAction(context.databaseDoc, { type: 'relation.subtable-local-field.rename', fieldId, policy: 'skip' }, () => {
      writeRelatedSubtableField(actual, { ...current, name: name.trim() || current.name });
    });
  }, [context.canWrite, context.databaseDoc, context.readOnly, fieldId, targetDatabaseId]);

  const updateLocalValue = useCallback(async (childRowId: string, localFieldId: string, value: string) => {
    try {
      const actual = context.databaseDoc.getMap(E.data_section).get(E.database)?.get(K.fields)?.get(fieldId);

      if (!actual || !context.canWrite || context.readOnly || readRelatedSubtable(actual) !== targetDatabaseId ||
        !readRelatedSubtableFields(actual).some((item) => item.id === localFieldId)) return;

      let sourceDoc = context.rowMap?.[rowId];

      if (!sourceDoc && context.ensureRow) {
        const ensured = await context.ensureRow(rowId);

        if (ensured) sourceDoc = ensured;
      }
      if (!sourceDoc) return;

      const sourceRow = sourceDoc.getMap(E.data_section).get(E.database_row) as Y.Map<unknown> | undefined;
      const sourceCells = sourceRow?.get(K.cells) as Y.Map<unknown> | undefined;
      const ownerCell = sourceCells?.get(fieldId) as Y.Map<unknown> | undefined;
      if (!(ownerCell instanceof Y.Map)) return;

      const linkedRows = ownerCell.get(K.data);

      if (!(linkedRows instanceof Y.Array) || !linkedRows.toArray().includes(childRowId)) return;

      const key = relatedSubtableValueKey(childRowId, localFieldId);

      if (ownerCell.get(key) === value) return;

      runDatabaseRowAction(sourceDoc, { type: 'relation.subtable-local-value', rowId, fieldId, fieldType: FieldType.Relation }, () => {
        ownerCell.set(key, value);
      });
    } catch {
      toast.error(t('relatedSubtables.localValueFailed'));
    }
  }, [context.canWrite, context.databaseDoc, context.ensureRow, context.readOnly, context.rowMap, fieldId, rowId, t, targetDatabaseId]);

  const localSubtable = useMemo<DatabaseLocalSubtableContext>(() => ({
    fields: localFields,
    canWrite: context.canWrite === true && !context.readOnly,
    editingFieldId,
    setEditingFieldId,
    createField: createLocalField,
    updateField: updateLocalField,
    getValue: (childRowId, localFieldId) => readRelatedSubtableValue(getOwnerCell(), childRowId, localFieldId),
    updateValue: updateLocalValue,
  }), [cell, context.canWrite, context.readOnly, createLocalField, editingFieldId, getOwnerCell, localFields,
    updateLocalField, updateLocalValue]);

  const updateRowIds = useCallback(() => {
    const next = relationData instanceof Y.Array ? relationData.toArray() : [];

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
    if (!context.getViewIdFromDatabaseId || !context.loadView) {
      setLoading(false);
      setFailed(true);
      return;
    }

    let cancelled = false;
    const getViewIdFromDatabaseId = context.getViewIdFromDatabaseId;
    const loadView = context.loadView;
    setLoading(true);

    void (async () => {
      try {
        const baseViewId = await getViewIdFromDatabaseId(targetDatabaseId);
        if (!baseViewId) throw new Error('Related database view is unavailable');

        const [databaseDoc, viewMeta] = await Promise.all([
          loadView(baseViewId, false, false, {
            databaseId: targetDatabaseId,
            databaseMetadataOnly: true,
          }),
          context.loadViewMeta
            ? context.loadViewMeta(baseViewId, undefined, { authoritative: true }).catch(() => null)
            : Promise.resolve(null),
        ]);
        if (cancelled) return;

        const database = databaseDoc?.getMap(E.data_section).get(E.database) as YDatabase | undefined;
        if (!databaseDoc || database?.get(K.id) !== targetDatabaseId) {
          throw new Error('Related database is unavailable');
        }

        const canWrite = Boolean(
          context.canWrite === true && !context.readOnly &&
          viewMeta?.view_id === baseViewId && !viewMeta.is_locked &&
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
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [context.canWrite, context.getViewIdFromDatabaseId, context.loadView, context.loadViewMeta,
    context.readOnly, field, targetDatabaseId, t]);

  const onRowCreated = useCallback(async (createdRowId: string) => {
    if (!targetDatabaseId || readRelatedSubtable(field) !== targetDatabaseId || !context.canWrite || context.readOnly) {
      toast.error(t('relatedSubtables.createdWithoutLink'));
      return;
    }

    try {
      await updateRelationCell({ insertedRowIds: [createdRowId] });
      const sourceRow = context.rowMap?.[rowId]?.getMap(E.data_section).get(E.database_row);
      const sourceCell = (sourceRow as Y.Map<unknown> | undefined)?.get(K.cells) as Y.Map<unknown> | undefined;
      const linked = relationRowIds(sourceCell?.get(fieldId) as RelationCell | undefined);

      if (!linked.includes(createdRowId)) toast.error(t('relatedSubtables.createdWithoutLink'));
    } catch {
      toast.error(t('relatedSubtables.createdWithoutLink'));
    }
  }, [context.canWrite, context.readOnly, context.rowMap, field, fieldId, rowId, t, targetDatabaseId, updateRelationCell]);

  const scope = useMemo(() => ({
    rowIds,
    scopeKey: JSON.stringify([rowId, fieldId, targetDatabaseId, rowIds]),
  }), [fieldId, rowId, rowIds, targetDatabaseId]);

  if (!targetDatabaseId) return null;

  const targetIsCurrent = loadedTarget?.databaseId === targetDatabaseId;
  const selectedViewId = targetIsCurrent && activeViewId ? activeViewId : loadedTarget?.baseViewId ?? '';

  return (
    <section aria-labelledby={labelId} className='my-6 min-w-0 rounded-lg border border-border-primary p-3 sm:p-4'
      data-testid='row-related-subtable'>
      <h3 id={labelId} className='mb-3 break-words text-base font-semibold'>
        <bdi>{field?.get(K.name) || t('relatedSubtables.title')}</bdi>
      </h3>
      {targetIsCurrent && selectedViewId ? (
        <>
          {loadedTarget.canWrite && (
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
            onRowCreated={loadedTarget.canWrite ? onRowCreated : undefined}
            localSubtable={localSubtable}
            readOnly={!loadedTarget.canWrite}
            canWrite={loadedTarget.canWrite}
            canShare={false}
            canComment={loadedTarget.canWrite && Boolean(context.canComment)}
            isDocumentBlock={false}
            embeddedHeight={undefined}
            paddingStart={0}
            paddingEnd={0}
            showActions
            onChangeView={setActiveViewId}
            onViewAdded={setActiveViewId}
            onOpenRowPage={(childRowId) => context.navigateToView?.(loadedTarget.baseViewId, childRowId)}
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

export default function RowRelatedSubtables({ rowId }: { rowId: string }) {
  const context = useDatabaseContext();
  const snapshot = useDatabaseSelector(getRelatedSubtableSnapshot);
  const label = useId();
  const { t } = useTranslation();
  const ids = JSON.parse(snapshot) as string[];
  if (!ids.length || context.dataSource?.type === 'history' || context.templateEditingRowId ||
      context.isDashboardWidget || !context.workspaceId || !context.getViewIdFromDatabaseId) return null;

  return (
    <section aria-labelledby={label} data-testid='row-related-subtables' className='min-w-0'>
      <h2 id={label} className='sr-only'>{t('relatedSubtables.title')}</h2>
      {ids.map((fieldId) => <RelatedSubtableSection key={fieldId} fieldId={fieldId} rowId={rowId} />)}
    </section>
  );
}
