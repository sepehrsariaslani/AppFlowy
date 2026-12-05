import { fireEvent, render, screen, within } from '@testing-library/react';

import { TimelineTableColumnsMenu } from '../TimelineTableColumnsMenu';

import type { ReactNode } from 'react';

jest.mock('@/components/database/components/field', () => ({
  FieldDisplay: ({ title }: { title: string }) => <span>{title}</span>,
}));
jest.mock('@/components/ui/switch', () => ({ Switch: () => null }));
jest.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenuItem: ({ onSelect, children, ...props }: {
    onSelect?: (event: { preventDefault: () => void }) => void;
    children: ReactNode;
  }) => <button {...props} onClick={(event) => onSelect?.(event)}>{children}</button>,
  DropdownMenuPortal: ({ children }: { children: ReactNode }) => <>{children}</>,
  DropdownMenuSub: ({ children }: { children: ReactNode }) => <div data-submenu>{children}</div>,
  DropdownMenuSubContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuSubTrigger: ({ children, ...props }: { children: ReactNode }) => <button {...props}>{children}</button>,
  DropdownMenuSeparator: () => <hr />,
}));

it('displays the saved order and sends explicit moves and visibility changes', () => {
  const onAction = jest.fn();
  const properties = [
    { id: 'due', name: 'Due date' }, { id: 'status', name: 'Status' }, { id: 'owner', name: 'Owner' },
  ];

  render(<TimelineTableColumnsMenu properties={properties} columnIds={['owner', 'gone', 'status']} onAction={onAction} />);
  expect(screen.getAllByRole('menuitemcheckbox').map((item) => item.textContent)).toEqual(['Owner', 'Status', 'Due date']);
  expect(screen.queryByTestId('timeline-column-order-gone')).toBeNull();

  const owner = within(screen.getByTestId('timeline-column-order-owner').closest('[data-submenu]') as HTMLElement);
  expect((owner.getByRole('button', { name: /moveColumnEarlier|move earlier/i }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(owner.getByRole('button', { name: /moveColumnLater|move later/i }));
  expect(onAction).toHaveBeenLastCalledWith({ type: 'move', fieldId: 'owner', direction: 1 });
  fireEvent.click(screen.getByTestId('timeline-table-field-due'));
  expect(onAction).toHaveBeenLastCalledWith({ type: 'show', fieldId: 'due' });
  fireEvent.click(screen.getByTestId('timeline-table-field-owner'));
  expect(onAction).toHaveBeenLastCalledWith({ type: 'hide', fieldId: 'owner' });
});
