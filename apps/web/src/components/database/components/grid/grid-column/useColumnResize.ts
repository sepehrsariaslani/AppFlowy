import { useCallback, useRef, useState } from 'react';

import { useDatabaseContext } from '@/application/database-yjs';
import { useResizeColumnWidthDispatch } from '@/application/database-yjs/dispatch';
import { RenderColumn } from '@/components/database/components/grid/grid-column';

const MIN_COLUMN_WIDTH = 50;

export function useColumnResize (
  columns: RenderColumn[],
) {
  const [isResizing, setIsResizing] = useState(false);
  const {
    readOnly,
  } = useDatabaseContext();
  const resizeColumn = useResizeColumnWidthDispatch();
  const dragStateRef = useRef<{
    fieldId: string;
    initialWidth: number;
    currentDelta: number;
    direction: 1 | -1;
    element: HTMLElement | null;
  } | null>(null);

  const handleResizeMove = useCallback((e: MouseEvent) => {
    const dragState = dragStateRef.current;

    if (!dragState) return;

    const { movementX } = e;

    dragState.currentDelta += movementX * dragState.direction;

    const newWidth = Math.max(MIN_COLUMN_WIDTH, dragState.initialWidth + dragState.currentDelta);

    const headerCell = dragState.element?.closest('[data-column-id]');

    if (!headerCell) return;

    (headerCell as HTMLElement).style.width = `${newWidth}px`;

  }, []);

  const handleResizeEnd = useCallback(() => {
    const dragState = dragStateRef.current;

    if (!dragState) return;

    const finalWidth = Math.max(MIN_COLUMN_WIDTH, dragState.initialWidth + dragState.currentDelta);

    resizeColumn(dragState.fieldId, finalWidth);
    setIsResizing(false);

    document.removeEventListener('mousemove', handleResizeMove);
    document.removeEventListener('mouseup', handleResizeEnd);

    document.body.style.cursor = '';
    document.body.classList.remove('resize-active');

    const headerCell = dragState.element?.closest('[data-column-id]');

    if (headerCell) {
      headerCell.classList.remove('resizing');
    }

    dragStateRef.current = null;
  }, [handleResizeMove, resizeColumn]);

  const handleResizeStart = useCallback((fieldId: string, element: HTMLElement) => {
    if (readOnly) return;
    const column = columns.find(col => col.fieldId === fieldId);

    if (!column) return;

    dragStateRef.current = {
      fieldId,
      initialWidth: column.width,
      currentDelta: 0,
      // A column grows towards the logical end of its own grid, including
      // embedded LTR grids inside an RTL application. Keep the edge fixed
      // for this gesture even if a locale change happens mid-drag.
      direction: window.getComputedStyle(element).direction === 'rtl' ? -1 : 1,
      element,
    };

    setIsResizing(true);

    document.addEventListener('mousemove', handleResizeMove);
    document.addEventListener('mouseup', handleResizeEnd);

    document.body.style.cursor = 'col-resize';
    document.body.classList.add('resize-active');

    const headerCell = element.closest('[data-column-id]');

    if (headerCell) {
      headerCell.classList.add('resizing');
    }
  }, [columns, readOnly, handleResizeMove, handleResizeEnd]);

  return {
    columns,
    isResizing,
    handleResizeStart,
    getColumnById: useCallback(
      (id: string) => columns.find(col => col.fieldId === id),
      [columns],
    ),
  };
}