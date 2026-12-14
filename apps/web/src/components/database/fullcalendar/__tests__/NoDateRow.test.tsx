import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

import { NoDateRow } from '../NoDateRow';

const mockNavigate = jest.fn();
let mockCanNavigate = true;

jest.mock('@fullcalendar/interaction', () => ({ Draggable: jest.fn(() => ({ destroy: jest.fn() })) }));
jest.mock('@/application/database-yjs', () => ({
  useCellSelector: () => ({ data: 'پروژه ۲' }),
  useDatabaseContext: () => ({ navigateToRow: mockCanNavigate ? mockNavigate : undefined }),
}));
jest.mock('@/application/database-yjs/context', () => ({ useReadOnly: () => true }));
jest.mock('@/components/database/components/cell', () => ({
  Cell: () => <span>پروژه ۲</span>,
}));
jest.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipContent: () => null,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { title: string }) =>
      (values ? key + ': ' + values.title : key),
  }),
}));

it('opens an undated record through a focusable native button without starting a drag', () => {
  mockNavigate.mockClear();
  const onDragStart = jest.fn();

  render(<NoDateRow rowId='event-2' primaryFieldId='title' isWeekView={false} onDragStart={onDragStart} />);
  const button = screen.getByRole('button', { name: 'calendar.settings.openUndatedRecord: پروژه ۲' });

  button.focus();
  expect(document.activeElement).toBe(button);
  fireEvent.mouseDown(button);
  expect(onDragStart).not.toHaveBeenCalled();
  expect(mockNavigate).not.toHaveBeenCalled();
  fireEvent.click(button, { detail: 0 });
  expect(mockNavigate).toHaveBeenCalledTimes(1);
  expect(mockNavigate).toHaveBeenCalledWith('event-2');
});

it('does not advertise a button when the current calendar has no navigation callback', () => {
  mockCanNavigate = false;
  try {
    render(<NoDateRow rowId='event-2' primaryFieldId='title' isWeekView={false} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('پروژه ۲')).toBeTruthy();
  } finally {
    mockCanNavigate = true;
  }
});
