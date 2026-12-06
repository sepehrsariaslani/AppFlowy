import { fireEvent, render, screen } from '@testing-library/react';

import Property from '../Property';

import type { ComponentPropsWithoutRef, ReactNode } from 'react';

const mockReadOnly = jest.fn(() => false);
const mockHide = jest.fn();
const mockShow = jest.fn();

jest.mock('@/application/database-yjs', () => ({
  useReadOnly: () => mockReadOnly(),
  useFieldSelector: () => ({ field: { get: (key: string) => key === 'is_primary' ? false : 'موعد' } }),
}));
jest.mock('@/application/database-yjs/dispatch', () => ({
  useHidePropertyDispatch: () => mockHide,
  useShowPropertyDispatch: () => mockShow,
}));
jest.mock('../usePropertyDragContext', () => ({
  usePropertyDragContext: () => ({ registerProperty: jest.fn(), instanceId: Symbol() }),
}));
jest.mock('src/components/database/components/field/FieldDisplay', () => ({
  __esModule: true, default: () => <span>موعد</span>,
}));
jest.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: ReactNode }) => children,
  TooltipTrigger: ({ children }: { children: ReactNode }) => children,
  TooltipContent: () => null,
}));
jest.mock('@/components/ui/dropdown-menu', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    DropdownMenuItem: React.forwardRef<HTMLDivElement, ComponentPropsWithoutRef<'div'>>(
      ({ onSelect: _onSelect, ...props }, ref) => <div tabIndex={0} {...props} ref={ref} />
    ),
  };
});
jest.mock('@atlaskit/pragmatic-drag-and-drop/combine', () => ({ combine: () => () => {} }));
jest.mock('@atlaskit/pragmatic-drag-and-drop/element/adapter', () => ({
  draggable: jest.fn(), dropTargetForElements: jest.fn(),
}));

it('moves the focused List field vertically with Alt without toggling visibility', () => {
  const onKeyboardMove = jest.fn();
  mockReadOnly.mockReturnValue(false);
  const { rerender } = render(
    <Property property={{ id: 'due', visible: true }} onKeyboardMove={onKeyboardMove} orderHintId='hint' />
  );
  const item = screen.getByTestId('database-property-due');
  item.focus();

  expect(item.getAttribute('aria-keyshortcuts')).toBe('Alt+ArrowUp Alt+ArrowDown');
  fireEvent.keyDown(item, { key: 'ArrowUp' });
  expect(onKeyboardMove).not.toHaveBeenCalled();
  fireEvent.keyDown(item, { key: 'ArrowUp', altKey: true });
  fireEvent.keyDown(item, { key: 'ArrowDown', altKey: true });

  expect(onKeyboardMove.mock.calls).toEqual([['due', -1], ['due', 1]]);
  expect(mockHide).not.toHaveBeenCalled();
  expect(mockShow).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(item);

  mockReadOnly.mockReturnValue(true);
  rerender(<Property property={{ id: 'due', visible: true }} onKeyboardMove={onKeyboardMove} />);
  fireEvent.keyDown(item, { key: 'ArrowUp', altKey: true });
  expect(item.getAttribute('aria-keyshortcuts')).toBeNull();
  expect(onKeyboardMove).toHaveBeenCalledTimes(2);
});
