import { forwardRef, useState } from 'react';

const DatabaseStickyHorizontalScrollbar = forwardRef<HTMLDivElement, {
  visible: boolean,
  totalSize: number,
  onScrollLeft: (left: number) => void,
  direction?: 'ltr' | 'rtl',
  syncWithoutMouse?: boolean,
}>(({
  visible,
  totalSize,
  onScrollLeft,
  direction,
  syncWithoutMouse = false,
}, ref) => {
  const [draggingBottomScrollbar, setDraggingBottomScrollbar] = useState(false);

  return <div
    ref={ref}
    dir={direction}
    onMouseDown={() => setDraggingBottomScrollbar(true)}
    onMouseUp={() => setDraggingBottomScrollbar(false)}
    style={{
      scrollBehavior: 'auto',
      visibility: visible ? 'visible' : 'hidden',
    }}
    onScroll={e => {
      if (!syncWithoutMouse && !draggingBottomScrollbar) return;
      const scrollLeft = e.currentTarget.scrollLeft;

      onScrollLeft(scrollLeft);
    }}
    className={'appflowy-visible-scrollbar h-3 w-full overflow-y-hidden overflow-x-auto'}
  >
    <div
      style={{
        width: `${totalSize}px`,
      }}
    >
      &nbsp;
    </div>
  </div>;
});

export default DatabaseStickyHorizontalScrollbar;
