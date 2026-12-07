import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { DatabaseContext, type DatabaseContextState } from '@/application/database-yjs/context';
import type { YDatabaseField, YDoc } from '@/application/types';
import RowPropertyCell from '@/components/database/components/database-row/RowPropertyCell';

type RelatedSubtableColumn = { id: string; name: string; field: YDatabaseField };

interface RelatedSubtableGridProps {
  context: DatabaseContextState;
  databaseDoc: YDoc;
  viewId: string;
  rows: Record<string, YDoc>;
  rowIds: string[];
  columns: RelatedSubtableColumn[];
  canWrite: boolean;
  renderReadOnlyCell: (rowId: string, rowDoc: YDoc, column: RelatedSubtableColumn) => ReactNode;
  onOpenRow?: (rowId: string) => void;
}

export default function RelatedSubtableGrid({
  context,
  databaseDoc,
  viewId,
  rows,
  rowIds,
  columns,
  canWrite,
  renderReadOnlyCell,
  onOpenRow,
}: RelatedSubtableGridProps) {
  const { t } = useTranslation();
  const cellContext = useMemo<DatabaseContextState>(
    () => ({
      ...context,
      databaseDoc,
      databasePageId: viewId,
      activeViewId: viewId,
      rowMap: rows,
      readOnly: !canWrite,
      canWrite,
      // The parent view's ordering and template state must not leak into cells
      // that belong to this related database.
      rowOrdersStore: undefined,
      rowOrdersSource: undefined,
      templateEditingRowId: undefined,
      isDashboardWidget: false,
    }),
    [canWrite, context, databaseDoc, rows, viewId]
  );

  return (
    <DatabaseContext.Provider value={cellContext}>
      <tbody data-testid='related-subtable-editable-grid'>
        {rowIds.map((rowId) => {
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
                              onClick={() => onOpenRow(rowId)}>
                              <span className='sr-only'>{t('relatedSubtables.openRow')} </span>{readOnlyValue}
                            </button>
                          : readOnlyValue}
                    </div>
                    {canWrite && index === 0 && onOpenRow && (
                      <button
                        type='button'
                        className='shrink-0 rounded px-2 py-1 text-text-action hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2'
                        aria-label={t('relatedSubtables.openRow')}
                        title={t('relatedSubtables.openRow')}
                        onClick={() => onOpenRow(rowId)}
                      >
                        <span aria-hidden='true'>↗</span>
                      </button>
                    )}
                  </div>
                </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </DatabaseContext.Provider>
  );
}
