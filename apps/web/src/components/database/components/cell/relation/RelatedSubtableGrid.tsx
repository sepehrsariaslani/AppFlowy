import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { DatabaseContext, type DatabaseContextState, type RelatedSubtableRowActions } from '@/application/database-yjs/context';
import type { SubtableMoveDirection } from '@/application/database-yjs/relation/move-subtable-row';
import { useRelatedSubtableRowActions } from '@/application/database-yjs/relation/useRelatedSubtableRowActions';
import type { YDatabaseField, YDoc } from '@/application/types';
import RowPropertyCell from '@/components/database/components/database-row/RowPropertyCell';
import { RelatedSubtableRemoveDialog } from './RelatedSubtableRemoveDialog';

type RelatedSubtableColumn = { id: string; name: string; field: YDatabaseField };

interface RelatedSubtableGridProps {
  context: DatabaseContextState;
  databaseDoc: YDoc;
  viewId: string;
  rows: Record<string, YDoc>;
  rowIds: string[];
  columns: RelatedSubtableColumn[];
  canWrite: boolean;
  onMoveRow?: (rowId: string, direction: SubtableMoveDirection) => void | Promise<void>;
  movingRow?: boolean;
  renderReadOnlyCell: (rowId: string, rowDoc: YDoc, column: RelatedSubtableColumn) => ReactNode;
  onOpenRow?: (rowId: string, actions?: RelatedSubtableRowActions) => void;
  sourceRowId?: string;
  sourceFieldId?: string;
}

export default function RelatedSubtableGrid(props: RelatedSubtableGridProps) {
  if (!props.sourceRowId || !props.sourceFieldId) return <RelatedSubtableGridContent {...props} />;
  return <DatabaseContext.Provider value={props.context}>
    <RelatedSubtableGridWithActions {...props} />
  </DatabaseContext.Provider>;
}

function RelatedSubtableGridWithActions(props: RelatedSubtableGridProps) {
  const actions = useRelatedSubtableRowActions(
    props.context, props.sourceRowId, props.sourceFieldId!, props.databaseDoc, props.viewId
  );

  return <RelatedSubtableGridContent {...props} rowActions={actions} />;
}

function RelatedSubtableGridContent({
  context,
  databaseDoc,
  viewId,
  rows,
  rowIds,
  columns,
  canWrite,
  onMoveRow,
  movingRow,
  renderReadOnlyCell,
  onOpenRow,
  rowActions,
}: RelatedSubtableGridProps & { rowActions?: RelatedSubtableRowActions }) {
  const { t } = useTranslation();
  const [removingRow, setRemovingRow] = useState<string>();
  const cellContext = useMemo<DatabaseContextState>(
    () => ({
      ...context,
      databaseDoc,
      databasePageId: viewId,
      activeViewId: viewId,
      rowMap: rows,
      readOnly: !canWrite,
      canWrite,
      relatedSubtableRowActions: rowActions,
      rowIdScope: undefined,
      childRowOwner: undefined,
      localSubtable: undefined,
      ensureRow: async (id) => rows[id],
      // The parent view's ordering and template state must not leak into cells
      // that belong to this related database.
      rowOrdersStore: undefined,
      rowOrdersSource: undefined,
      templateEditingRowId: undefined,
      isDashboardWidget: false,
    }),
    [canWrite, context, databaseDoc, rowActions, rows, viewId]
  );

  return (
    <DatabaseContext.Provider value={cellContext}>
      <tbody data-testid='related-subtable-editable-grid'>
        {rowIds.map((rowId, rowIndex) => {
          if (!rows[rowId]) return null;

          return (
            <tr key={rowId} data-testid={`related-subtable-row-${rowId}`}>
              {columns.map((column, index) => {
                const readOnlyValue = canWrite ? null : renderReadOnlyCell(rowId, rows[rowId], column);

                return (
                <td key={column.id} dir='auto' className='min-w-24 break-words border-b border-border-primary p-2 align-top'>
                  <div className='flex min-w-0 items-center gap-1'>
                    <div data-testid={`related-subtable-cell-${rowId}-${column.id}`} className='min-w-0 flex-1'>
                      {canWrite
                        ? <RowPropertyCell fieldId={column.id} rowId={rowId} templateStyle />
                        : index === 0 && onOpenRow
                          ? <button type='button' className='text-start underline focus-visible:outline focus-visible:outline-2'
                              title={t('relatedSubtables.openRow')}
                              onClick={() => rowActions ? onOpenRow(rowId, rowActions) : onOpenRow(rowId)}>{readOnlyValue}</button>
                          : readOnlyValue}
                    </div>
                    {canWrite && index === 0 && onOpenRow && (
                      <button
                        type='button'
                        className='min-h-11 shrink-0 rounded px-2 text-text-action hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 sm:min-h-8'
                        onClick={() => rowActions ? onOpenRow(rowId, rowActions) : onOpenRow(rowId)}
                      >
                        {t('relatedSubtables.editRow')}
                      </button>
                    )}
                    {canWrite && index === 0 && rowActions && (
                      <button type='button'
                        className='min-h-11 shrink-0 rounded px-2 text-text-error hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 sm:min-h-8'
                        onClick={() => setRemovingRow(rowId)}>
                        {t(rowActions.mode === 'owned' ? 'relatedSubtables.deleteRow' : 'relatedSubtables.unlinkRow')}
                      </button>
                    )}
                    {canWrite && index === 0 && onMoveRow && (
                      <div className='flex shrink-0 items-center'>
                        {(['up', 'down'] as const).map((direction) => (
                          <button key={direction} type='button'
                            className='min-h-11 min-w-11 rounded text-text-action enabled:hover:bg-fill-content-hover disabled:opacity-40 focus-visible:outline focus-visible:outline-2 sm:min-h-8 sm:min-w-8'
                            aria-label={t(direction === 'up' ? 'relatedSubtables.moveRowUp' : 'relatedSubtables.moveRowDown')}
                            title={t(direction === 'up' ? 'relatedSubtables.moveRowUp' : 'relatedSubtables.moveRowDown')}
                            disabled={movingRow || (direction === 'up' ? rowIndex === 0 : rowIndex === rowIds.length - 1)}
                            onClick={() => void onMoveRow(rowId, direction)}>
                            <span aria-hidden='true'>{direction === 'up' ? '↑' : '↓'}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
      {removingRow && rowActions && canWrite && <RelatedSubtableRemoveDialog
        rowId={removingRow} actions={rowActions} onClose={() => setRemovingRow(undefined)} />}
    </DatabaseContext.Provider>
  );
}
