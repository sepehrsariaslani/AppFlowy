import { VirtualItem } from '@tanstack/react-virtual';
import { memo, useMemo } from 'react';

import { FieldType, useDatabaseContext, useFieldSelector, useReadOnly } from '@/application/database-yjs';
import { YjsDatabaseKey } from '@/application/types';
import OpenAction from '@/components/database/components/database-row/OpenAction';
import GridCell from '@/components/database/components/grid/grid-cell/GridCell';
import { GridColumnType, RenderColumn } from '@/components/database/components/grid/grid-column/useRenderFields';
import { getRenderRowKey, RenderRow, RenderRowType } from '@/components/database/components/grid/grid-row';
import { useGridFrozenColumn } from '@/components/database/grid/GridFrozenColumnContext';
import {
  useGridInteractionActions,
  useIsGridCellActive,
  useIsGridRowHovered,
} from '@/components/database/grid/useGridContext';
import { isFieldEditingDisabled } from '@/components/database/utils/field-editing';
import { cn } from '@/lib/utils';

/** One cell of a grid row; like the row, it takes the row's index and render row, not the whole stream. */
function GridVirtualColumn({
  rowIndex,
  rowData,
  columns,
  column,
  onResizeColumnStart,
}: {
  rowIndex: number;
  rowData: RenderRow;
  columns: RenderColumn[];
  column: VirtualItem;
  onResizeColumnStart?: (fieldId: string, element: HTMLElement) => void;
}) {
  const rowKey = getRenderRowKey(rowData);
  const { setActiveCell } = useGridInteractionActions();
  const readOnly = useReadOnly();
  const { readOnlyPresentation, navigateToRow } = useDatabaseContext();
  const presentation = readOnly ? readOnlyPresentation : undefined;
  const columnData = useMemo(() => columns[column.index], [columns, column.index]);
  const { field } = useFieldSelector(columnData.fieldId || '');
  const fieldType = columnData.localSubtableField
    ? FieldType.RichText
    : field ? (Number(field.get(YjsDatabaseKey.type)) as FieldType) : undefined;
  const disableRelationRollupEdit = isFieldEditingDisabled(fieldType);
  const notNeedSelected = useMemo(
    () =>
      [
        FieldType.Checkbox,
        FieldType.Summary,
        FieldType.Translate,
        FieldType.CreatedTime,
        FieldType.LastEditedTime,
      ].includes(fieldType as FieldType) || disableRelationRollupEdit,
    [disableRelationRollupEdit, fieldType]
  );
  const active = useIsGridCellActive(rowKey, columnData.fieldId || '');
  const hovered = useIsGridRowHovered(rowKey, Boolean(columnData.isPrimary));
  const isActiveCell = !notNeedSelected && active && fieldType !== undefined && columnData.fieldId !== undefined;
  const isHoverRow = hovered && !isActiveCell;

  const showActions = Boolean(isHoverRow && columnData.isPrimary && rowData.rowId);
  const rowType = rowData.type;
  const frozenColumn = useGridFrozenColumn();
  const isFrozenColumn = frozenColumn.index >= 0 && column.index <= frozenColumn.index;
  const isFrozenEdge = isFrozenColumn && column.index === frozenColumn.index;

  return (
    <div
      data-column-id={columnData.fieldId}
      data-row-key={rowKey}
      data-parity-id={
        rowType === RenderRowType.Header && column.index === 0 ? 'dash-widget-grid-first-column' : undefined
      }
      data-active-cell={isActiveCell || undefined}
      data-hover-row={isHoverRow || undefined}
      key={column.key}
      data-is-primary={columnData.isPrimary}
      role={presentation && rowData.type === RenderRowType.Header ? 'columnheader' :
        presentation && rowData.type === RenderRowType.Row ? 'cell' : undefined}
      aria-sort={presentation?.onSortField && rowData.type === RenderRowType.Header
        ? presentation.sort && presentation.sort.fieldId === columnData.fieldId ? presentation.sort.direction : 'none'
        : undefined}
      onClick={(e) => {
        if (presentation && columnData.isPrimary && rowData.type === RenderRowType.Row && rowData.rowId) {
          if (!(e.target instanceof Element) || !e.target.closest('button, a, [role=button]')) {
            navigateToRow?.(rowData.rowId);
          }

          return;
        }

        if (readOnly || columnData.localSubtableField) return;
        if (disableRelationRollupEdit) return;
        if (
          rowData.type === RenderRowType.Row &&
          columnData.type === GridColumnType.Field &&
          rowData.rowId &&
          columnData.fieldId
        ) {
          e.stopPropagation();
          setActiveCell({
            rowId: rowData.rowId,
            rowKey,
            fieldId: columnData.fieldId,
          });
        }
      }}
      className={cn(
        'grid-row-cell relative min-h-fit',
        presentation?.renderRowActions && columnData.isPrimary && rowData.type === RenderRowType.Row && 'pe-24',
        isFrozenColumn && 'bg-background-primary data-[hover-row=true]:bg-fill-content-hover',
        readOnly ||
          [FieldType.CreatedTime, FieldType.LastEditedTime].includes(fieldType as FieldType) ||
          disableRelationRollupEdit
          ? 'cursor-text'
          : 'cursor-pointer',
        columnData.wrap ? 'whitespace-prewrap' : 'whitespace-nowrap',
        rowType === RenderRowType.Header && 'hover:bg-fill-content-hover',
        column.index === 0 || rowType === RenderRowType.CalculateRow ? '' : 'border-l border-border-primary',
        rowIndex === 0 || rowType === RenderRowType.CalculateRow ? '' : 'border-t border-border-primary',
        readOnly && rowType === RenderRowType.CalculateRow ? 'border-t border-border-primary' : ''
      )}
      style={{
        width: column.size,
        ...(isFrozenColumn
          ? {
              position: 'sticky' as const,
              insetInlineStart: column.start,
              zIndex: rowType === RenderRowType.Header ? 4 : 1,
              borderInlineEnd: isFrozenEdge ? '1px solid var(--border-primary)' : undefined,
            }
          : {}),
      }}
    >
      <GridCell
        rowIndex={rowIndex}
        rowData={rowData}
        columnIndex={column.index}
        columns={columns}
        onResizeColumnStart={onResizeColumnStart}
      />

      {presentation?.renderRowActions && columnData.isPrimary && rowData.type === RenderRowType.Row && rowData.rowId ? (
        <div className='absolute end-2 top-1/2 z-10 flex -translate-y-1/2 items-center gap-1'
          onClick={(event) => event.stopPropagation()}>
          {presentation.renderRowActions(rowData.rowId)}
          <OpenAction rowId={rowData.rowId} labelKey='grid.row.open' />
        </div>
      ) : showActions && (
        <div className={'absolute right-2 top-1/2 z-10 min-w-0 -translate-y-1/2'}>
          <OpenAction rowId={rowData.rowId!} />
        </div>
      )}
      {isActiveCell && (
        <div
          className={
            'pointer-events-none absolute bottom-[-1px] left-0 top-[-0.5px] z-10 w-[calc(100%+1px)] rounded-[2px] border-2 border-border-theme-thick'
          }
        />
      )}
    </div>
  );
}

export default memo(GridVirtualColumn);
