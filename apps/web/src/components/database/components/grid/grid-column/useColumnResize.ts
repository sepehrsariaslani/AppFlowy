import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import { useDatabaseContext } from '@/application/database-yjs';
import { useResizeColumnWidthDispatch } from '@/application/database-yjs/dispatch';
import { RenderColumn } from '@/components/database/components/grid/grid-column';

const MIN_COLUMN_WIDTH = 50;

type ResizeDrag = {
  fieldId: string;
  initialWidth: number;
  currentDelta: number;
  direction: 1 | -1;
  header: HTMLElement | null;
  originalWidth: string;
  previewWidth: string | null;
  previousCursor: string;
  hadResizeClass: boolean;
  removeListeners: () => void;
};

export function useColumnResize(columns: RenderColumn[], gridRef?: RefObject<HTMLElement | null>) {
  const [isResizing, setIsResizing] = useState(false);
  const { readOnly } = useDatabaseContext();
  const resizeColumn = useResizeColumnWidthDispatch();
  const dragStateRef = useRef<ResizeDrag | null>(null);
  const readOnlyRef = useRef(readOnly);
  const resizeColumnRef = useRef(resizeColumn);

  readOnlyRef.current = readOnly;
  resizeColumnRef.current = resizeColumn;

  const finishResize = useCallback((commit: boolean, updateState = true) => {
    const drag = dragStateRef.current;

    if (!drag) return;
    dragStateRef.current = null;
    drag.removeListeners();
    document.body.style.cursor = drag.previousCursor;
    if (!drag.hadResizeClass) document.body.classList.remove('resize-active');
    drag.header?.classList.remove('resizing');

    const canCommit = commit && !readOnlyRef.current;

    // Do not overwrite a width that another update has since placed on the cell.
    if (!canCommit && drag.header && drag.previewWidth === drag.header.style.width) {
      drag.header.style.width = drag.originalWidth;
    }

    if (updateState) setIsResizing(false);

    if (canCommit) {
      resizeColumnRef.current(drag.fieldId, Math.max(MIN_COLUMN_WIDTH, drag.initialWidth + drag.currentDelta));
    }
  }, []);

  // An access change or a removed grid must not leave the document in resize
  // mode or write a stale width after editing becomes unavailable.
  useEffect(() => {
    if (readOnly) finishResize(false);
  }, [readOnly, finishResize]);
  useEffect(() => () => finishResize(false, false), [finishResize]);

  const handleResizeStart = useCallback((fieldId: string, element: HTMLElement) => {
    if (readOnly || dragStateRef.current) return;
    const column = columns.find(col => col.fieldId === fieldId);

    if (!column) return;
    const header = element.closest<HTMLElement>('[data-column-id]');
    const onMove = (event: MouseEvent) => {
      const drag = dragStateRef.current;

      if (!drag) return;
      drag.currentDelta += event.movementX * drag.direction;
      if (drag.header) {
        drag.previewWidth = `${Math.max(MIN_COLUMN_WIDTH, drag.initialWidth + drag.currentDelta)}px`;
        drag.header.style.width = drag.previewWidth;
      }
    };

    const onUp = () => finishResize(true);
    const onBlur = () => finishResize(false);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finishResize(false);
    };

    dragStateRef.current = {
      fieldId,
      initialWidth: column.width,
      currentDelta: 0,
      // The grid's layout, not text direction on a nested header or its
      // content, determines which edge is being dragged.
      direction: window.getComputedStyle(gridRef?.current ?? element).direction === 'rtl' ? -1 : 1,
      header,
      originalWidth: header?.style.width ?? '',
      previewWidth: null,
      previousCursor: document.body.style.cursor,
      hadResizeClass: document.body.classList.contains('resize-active'),
      removeListeners: () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        document.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('blur', onBlur);
      },
    };
    setIsResizing(true);
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
    document.body.style.cursor = 'col-resize';
    document.body.classList.add('resize-active');
    header?.classList.add('resizing');
  }, [columns, readOnly, finishResize, gridRef]);

  return {
    columns,
    isResizing,
    handleResizeStart,
    getColumnById: useCallback((id: string) => columns.find(col => col.fieldId === id), [columns]),
  };
}
