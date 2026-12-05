import { act, fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';

import { ResizeHandle } from '../ResizeHandle';
import { useColumnResize } from '../useColumnResize';

import type { RenderColumn } from '../useRenderFields';

const mockResize = jest.fn();
let mockReadOnly = false;

jest.mock('@/application/database-yjs', () => ({ useDatabaseContext: () => ({ readOnly: mockReadOnly }) }));
jest.mock('@/application/database-yjs/dispatch', () => ({ useResizeColumnWidthDispatch: () => mockResize }));

function Fixture({ direction, headerDirection = direction }: { direction: 'ltr' | 'rtl'; headerDirection?: 'ltr' | 'rtl' }) {
  const columns = [{ fieldId: 'title', width: 100 }] as RenderColumn[];
  const gridRef = useRef<HTMLDivElement>(null);
  const { handleResizeStart } = useColumnResize(columns, gridRef);

  return <div ref={gridRef} style={{ direction }}><div data-column-id='title'><ResizeHandle fieldId='title' style={{ direction: headerDirection }} onResizeStart={handleResizeStart} /></div></div>;
}

function move(delta: number) {
  const event = new MouseEvent('mousemove', { bubbles: true });

  Object.defineProperty(event, 'movementX', { value: delta });
  act(() => { document.dispatchEvent(event); });
}

beforeEach(() => { mockResize.mockReset(); mockReadOnly = false; });
afterEach(() => { document.body.style.cursor = ''; document.body.classList.remove('resize-active'); });

test.each([
  ['ltr', 30],
  ['rtl', -30],
] as const)('dragging the outward edge increases the width in %s', (direction, delta) => {
  const { container } = render(<Fixture direction={direction} />);
  const handle = container.querySelector<HTMLElement>('.column-resize-handle')!;
  const cell = container.querySelector<HTMLElement>('[data-column-id]')!;

  expect(handle.style.insetInlineEnd).toBe('-3px');
  expect(handle.style.right).toBe('');
  fireEvent.mouseDown(handle, { button: 0 });
  move(delta);
  expect(cell.style.width).toBe('130px');
  fireEvent.mouseUp(document);
  expect(mockResize).toHaveBeenCalledWith('title', 130);
});

test.each([
  ['rtl', 'ltr', -30],
  ['ltr', 'rtl', 30],
] as const)('uses the %s grid direction when a nested header uses %s', (direction, headerDirection, delta) => {
  const { container } = render(<Fixture direction={direction} headerDirection={headerDirection} />);
  const handle = container.querySelector<HTMLElement>('.column-resize-handle')!;

  fireEvent.mouseDown(handle, { button: 0 });
  move(delta);
  fireEvent.mouseUp(document);
  expect(mockResize).toHaveBeenCalledWith('title', 130);
});

test('RTL dragging toward the column shrinks it and respects the minimum width', () => {
  const { container } = render(<Fixture direction='rtl' />);
  const handle = container.querySelector<HTMLElement>('.column-resize-handle')!;
  const cell = container.querySelector<HTMLElement>('[data-column-id]')!;

  fireEvent.mouseDown(handle, { button: 0 });
  move(90);
  expect(cell.style.width).toBe('50px');
  fireEvent.mouseUp(document);
  expect(mockResize).toHaveBeenCalledWith('title', 50);
});

test('read-only and secondary-button gestures do not write', () => {
  mockReadOnly = true;
  const { container, rerender } = render(<Fixture direction='rtl' />);
  const handle = container.querySelector<HTMLElement>('.column-resize-handle')!;

  fireEvent.mouseDown(handle, { button: 0 });
  move(-30);
  fireEvent.mouseUp(document);
  expect(mockResize).not.toHaveBeenCalled();
  mockReadOnly = false;
  rerender(<Fixture direction='rtl' />);
  fireEvent.mouseDown(handle, { button: 2 });
  move(-30);
  fireEvent.mouseUp(document);
  expect(mockResize).not.toHaveBeenCalled();
});

test('keeps the edge direction chosen at the start of the drag', () => {
  const { container, rerender } = render(<Fixture direction='rtl' />);
  const handle = container.querySelector<HTMLElement>('.column-resize-handle')!;

  fireEvent.mouseDown(handle, { button: 0 });
  rerender(<Fixture direction='ltr' />);
  move(-25);
  fireEvent.mouseUp(document);
  expect(mockResize).toHaveBeenCalledWith('title', 125);
});

test.each(['blur', 'Escape'] as const)('cancels a resize on %s and restores the original width', (reason) => {
  const { container } = render(<Fixture direction='rtl' />);
  const handle = container.querySelector<HTMLElement>('.column-resize-handle')!;
  const cell = container.querySelector<HTMLElement>('[data-column-id]')!;

  cell.style.width = '100px';
  fireEvent.mouseDown(handle, { button: 0 });
  move(-30);
  expect(cell.style.width).toBe('130px');
  if (reason === 'blur') fireEvent.blur(window);
  else fireEvent.keyDown(document, { key: 'Escape' });
  expect(cell.style.width).toBe('100px');
  expect(document.body.classList.contains('resize-active')).toBe(false);
  fireEvent.mouseUp(document);
  expect(mockResize).not.toHaveBeenCalled();
});

test('removing the grid cancels the gesture and releases document listeners', () => {
  const { container, unmount } = render(<Fixture direction='rtl' />);
  const handle = container.querySelector<HTMLElement>('.column-resize-handle')!;

  document.body.style.cursor = 'pointer';
  fireEvent.mouseDown(handle, { button: 0 });
  move(-30);
  unmount();
  expect(document.body.style.cursor).toBe('pointer');
  expect(document.body.classList.contains('resize-active')).toBe(false);
  move(-50);
  fireEvent.mouseUp(document);
  expect(mockResize).not.toHaveBeenCalled();
});

test('losing edit access while dragging cancels instead of saving the width', () => {
  const { container, rerender } = render(<Fixture direction='rtl' />);
  const handle = container.querySelector<HTMLElement>('.column-resize-handle')!;
  const cell = container.querySelector<HTMLElement>('[data-column-id]')!;

  cell.style.width = '100px';
  fireEvent.mouseDown(handle, { button: 0 });
  move(-30);
  mockReadOnly = true;
  rerender(<Fixture direction='rtl' />);
  expect(cell.style.width).toBe('100px');
  expect(document.body.classList.contains('resize-active')).toBe(false);
  fireEvent.mouseUp(document);
  expect(mockResize).not.toHaveBeenCalled();
});
