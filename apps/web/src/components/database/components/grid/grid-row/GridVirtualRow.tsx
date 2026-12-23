import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
import { dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { attachClosestEdge, extractClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge';
import { VirtualItem } from '@tanstack/react-virtual';
import { uniqBy } from 'lodash-es';
import { Fragment, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { useDatabaseContext, useReadOnly, useSortsSelector } from '@/application/database-yjs';
import { DropRowIndicator } from '@/components/database/components/drag-and-drop/DropRowIndicator';
import { HOVER_CONTROLS_WIDTH, HoverControls } from '@/components/database/components/grid/controls/HoverControls';
import {
  GridDragState,
  ItemState,
  useGridDragContext,
} from '@/components/database/components/grid/drag-and-drop/GridDragContext';
import { RenderColumn } from '@/components/database/components/grid/grid-column';
import GridVirtualColumn from '@/components/database/components/grid/grid-column/GridVirtualColumn';
import { GridRowProvider } from '@/components/database/components/grid/grid-row/GridRowContext';
import { useGridRowDraggable } from '@/components/database/components/grid/grid-row/useGridRowDraggable';
import { getRenderRowKey, RenderRow, RenderRowType } from '@/components/database/components/grid/grid-row/useRenderRows';
import { ClearSortingConfirm } from '@/components/database/components/sorts/ClearSortingConfirm';
import {
  useGridContext,
  useGridInteractionActions,
  useIsGridRowActive,
} from '@/components/database/grid/useGridContext';
import { cn } from '@/lib/utils';
import { GridSubItemDisplayContext } from '@/components/database/grid/GridSubItemDisplay';
import { GridRowCheckbox } from '@/components/database/grid/GridRowSelection';

const idleState: ItemState = { type: GridDragState.IDLE };

/**
 * One row of the grid. It takes its index and its own render row, not the
 * virtualizer's item or the whole stream: both are new whenever rows are
 * added, and a row that did not change keeps its render then.
 */
function GridVirtualRow({
  rowIndex,
  rowData,
  columns,
  columnItems,
  totalSize,
  onResizeColumnStart,
  isSticky,
}: {
  isSticky?: boolean;
  columnItems: VirtualItem[];
  rowIndex: number;
  rowData: RenderRow;
  totalSize: number;
  columns: RenderColumn[];
  onResizeColumnStart?: (fieldId: string, element: HTMLElement) => void;
}) {
  const { registerRow, rowInstanceId: instanceId } = useGridDragContext();
  const rowId = rowData.rowId as string;
  const rowKey = getRenderRowKey(rowData);
  const rowType = rowData.type;
  const { isGrouped } = useGridContext();
  const subItemDisplay = useContext(GridSubItemDisplayContext);
  // Flattening is visual only: it must not unlock an otherwise disabled row reorder.
  const { isDashboardWidget, rowIdScope, readOnlyPresentation } = useDatabaseContext();
  const disableReorder = isGrouped || rowData.subItem !== undefined || Boolean(subItemDisplay?.flat) || Boolean(rowIdScope);
  const { setHoverRowKey } = useGridInteractionActions();
  const hasActiveCell = useIsGridRowActive(rowKey);
  const readOnly = useReadOnly();
  const innerRef = useRef<HTMLDivElement>(null);
  const dragHandleRef = useRef<HTMLDivElement | null>(null);
  // A stable ref callback keeps the memoized hover controls from re-rendering with the row.
  const setDragHandle = useCallback((element: HTMLDivElement | null) => {
    dragHandleRef.current = element;
  }, []);
  const [state, setState] = useState<ItemState>(idleState);
  const sorts = useSortsSelector();

  const [openClearSortsConfirmed, setOpenClearSortsConfirmed] = useState(false);

  const hasSorted = sorts.length > 0;
  const [before, after] = useMemo(
    () =>
      columnItems.length > 0 ? [columnItems[0].start, totalSize - columnItems[columnItems.length - 1].end] : [0, 0],
    [columnItems, totalSize]
  );

  const isRegularRow = rowType === RenderRowType.Row;
  // Header cells read this context: a new value on each render of the row
  // would re-render every header cell, with its field menu and dialogs.
  const rowContextValue = useMemo(
    () => ({ isSticky, subItem: rowData.subItem, groupId: rowData.groupId }),
    [isSticky, rowData.groupId, rowData.subItem]
  );

  useEffect(() => {
    const element = innerRef.current;
    const dragHandle = dragHandleRef.current;

    // The handle mounts with the hover controls, which only an editable grid
    // renders: `readOnly` re-runs this effect when they mount or unmount.
    if (!element || !dragHandle || !isRegularRow || disableReorder || readOnly) return;

    const data = {
      instanceId,
      rowId,
      index: rowIndex,
    };

    return combine(
      registerRow({ rowId, element }),
      dropTargetForElements({
        element,
        canDrop: ({ source }) => {
          if (hasSorted) {
            setOpenClearSortsConfirmed(true);
            return false;
          }

          return source.data && source.data.instanceId === instanceId && source.data.rowId !== rowId;
        },
        getIsSticky: () => true,
        getData({ input }) {
          return attachClosestEdge(data, {
            element,
            input,
            allowedEdges: ['top', 'bottom'],
          });
        },
        onDrag({ self }) {
          const closestEdge = extractClosestEdge(self.data);

          setState((current) => {
            if (current.type === GridDragState.IS_OVER && current.closestEdge === closestEdge) {
              return current;
            }

            return { type: GridDragState.IS_OVER, closestEdge };
          });
        },
        onDragLeave() {
          setState(idleState);
        },
        onDrop() {
          setState(idleState);
        },
      })
    );
  }, [hasSorted, rowId, rowIndex, registerRow, instanceId, dragHandleRef, disableReorder, isRegularRow, readOnly]);

  // Turning read-only mid-drag unregisters the row, and the adapter ends a drag (onDrop,
  // onDragLeave) only for entries still registered, so the row resets here: not in the
  // registrations' cleanups, which also run when a drag only re-registers (a new rowIndex), and
  // only when it shows a drag, as setting even an unchanged state here renders every row again.
  useEffect(() => {
    if ((readOnly || disableReorder) && state.type !== GridDragState.IDLE) setState(idleState);
  }, [readOnly, disableReorder, state.type]);

  useGridRowDraggable({
    elementRef: innerRef,
    dragHandleRef,
    // Only an editable row has a handle. Firefox prevents text selection
    // inside a native draggable ancestor.
    enabled: isRegularRow && !readOnly && !hasActiveCell && !disableReorder,
    instanceId,
    rowId,
    rowIndex,
    setState,
  });

  const children = useMemo(() => {
    const items = uniqBy(columnItems, 'key').sort((a, b) => a.index - b.index);

    return items.map((column, index) => {
      const previous = items[index - 1];
      const gap = previous ? Math.max(0, column.start - previous.end) : 0;

      return (
        <Fragment key={column.key}>
          {gap > 0 && <div aria-hidden className='shrink-0' style={{ width: gap }} />}
          <GridVirtualColumn
            columns={columns}
            rowIndex={rowIndex}
            rowData={rowData}
            column={column}
            onResizeColumnStart={onResizeColumnStart}
          />
        </Fragment>
      );
    });
  }, [columnItems, columns, rowIndex, rowData, onResizeColumnStart]);

  return (
    <GridRowProvider value={rowContextValue}>
      <div
        onMouseMove={() => setHoverRowKey(rowKey)}
        onMouseLeave={() => setHoverRowKey(undefined)}
        ref={innerRef}
        className={cn('relative flex')}
      >
        <div className='flex shrink-0 items-center' style={{ width: `${before}px` }}>
          {isRegularRow && !isDashboardWidget && !rowIdScope && !readOnlyPresentation && before >= 24 && <GridRowCheckbox rowId={rowId} />}
          {isRegularRow && !readOnly && (
            <HoverControls
              compact={before - (!isDashboardWidget && before >= 24 ? 24 : 0) < HOVER_CONTROLS_WIDTH}
              state={state}
              dragHandleRef={setDragHandle}
              rowId={rowId}
              rowKey={rowKey}
              groupFieldId={rowData.groupFieldId}
              groupId={rowData.groupId}
              canDrag={!disableReorder}
            />
          )}
        </div>
        <div
          data-testid={`grid-row-${rowId}`}
          role={readOnly && readOnlyPresentation && (isRegularRow || rowType === RenderRowType.Header) ? 'row' : undefined}
          data-row-key={rowKey}
          data-parity-id={
            rowType === RenderRowType.Header
              ? 'dash-widget-grid-header'
              : isRegularRow
              ? 'dash-widget-grid-row'
              : undefined
          }
          className={cn(
            'grid-table-row-content relative flex min-h-[36px]',
            state.type === GridDragState.DRAGGING && 'opacity-40'
          )}
        >
          {children}
          {state.type === GridDragState.IS_OVER && isRegularRow && state.closestEdge && (
            <DropRowIndicator edge={state.closestEdge} />
          )}
        </div>

        <div style={{ width: `${after}px` }} />
      </div>
      {openClearSortsConfirmed && (
        <ClearSortingConfirm onClose={() => setOpenClearSortsConfirmed(false)} open={openClearSortsConfirmed} />
      )}
    </GridRowProvider>
  );
}

export default memo(GridVirtualRow);
