import { fireEvent, render, screen } from '@testing-library/react';
import type { HTMLAttributes, ReactNode } from 'react';

import Properties from '../Properties';

const mockFields = [
  { id: 'title', name: 'عنوان', visible: true },
  { id: 'due', name: 'پیگیری‌کیفیت ۱۲', visible: false },
  { id: 'excluded', name: 'پیگیری‌کیفیت ۱۲', visible: true },
];

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('@/application/database-yjs', () => ({
  usePropertiesSelector: () => ({ properties: mockFields }),
}));
jest.mock('../Property', () => ({
  __esModule: true,
  default: ({ property, dragEnabled, onKeyboardMove }: {
    property: { id: string; name: string }; dragEnabled: boolean; onKeyboardMove?: unknown;
  }) => (
    <button data-testid={`database-property-${property.id}`} data-drag={dragEnabled} data-reorder={Boolean(onKeyboardMove)}>
      {property.name}
    </button>
  ),
}));
jest.mock('../usePropertyDragContext', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return { PropertyDragContext: React.createContext(null), usePropertyDragContextValue: () => null };
});
jest.mock('@/components/ui/dropdown-menu', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    DropdownMenuSub: ({ children, onOpenChange }: { children: ReactNode; onOpenChange?: (open: boolean) => void }) => (
      <div><button data-testid='close-properties' onClick={() => onOpenChange?.(false)} />{children}</div>
    ),
    DropdownMenuSubTrigger: ({ children }: { children: ReactNode }) => <button>{children}</button>,
    DropdownMenuPortal: ({ children }: { children: ReactNode }) => <>{children}</>,
    DropdownMenuSubContent: React.forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
      ({ children, ...props }, ref) => <div ref={ref} {...props}>{children}</div>
    ),
  };
});

it('finds a hidden named property without exposing excluded fields or reordering filtered results', () => {
  const onKeyboardMove = jest.fn();

  render(<Properties searchable onKeyboardMove={onKeyboardMove} excludeFieldId='excluded' />);
  const input = screen.getByRole('searchbox', { name: 'list.settings.searchProperties' }) as HTMLInputElement;
  expect(screen.getByTestId('database-property-due').getAttribute('data-drag')).toBe('true');

  fireEvent.change(input, { target: { value: 'پيگيري كيفيت 12' } });
  const result = screen.getByTestId('database-property-due');
  expect(result.getAttribute('data-drag')).toBe('false');
  expect(result.getAttribute('data-reorder')).toBe('false');
  expect(screen.queryByTestId('database-property-title')).toBeNull();
  expect(screen.queryByTestId('database-property-excluded')).toBeNull();

  fireEvent.keyDown(input, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(result);
  expect(onKeyboardMove).not.toHaveBeenCalled();

  fireEvent.change(input, { target: { value: 'مورد ناموجود' } });
  expect(screen.getByRole('status').textContent).toBe('list.settings.noPropertiesMatch');
  fireEvent.click(screen.getByTestId('close-properties'));
  expect(input.value).toBe('');
  expect(screen.getByTestId('database-property-title').getAttribute('data-reorder')).toBe('true');
});

it('leaves other property menus unchanged unless search is enabled', () => {
  render(<Properties />);
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(screen.getByTestId('database-property-due')).toBeTruthy();
});
