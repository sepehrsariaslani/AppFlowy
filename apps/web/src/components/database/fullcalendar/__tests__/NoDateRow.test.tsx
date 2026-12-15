import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

import { NoDateButton } from '../NoDateButton';
import { NoDateRow } from '../NoDateRow';
import type { CalendarEvent } from '@/application/database-yjs';

const mockNavigate = jest.fn();
let mockCanNavigate = true;

jest.mock('@fullcalendar/interaction', () => ({ Draggable: jest.fn(() => ({ destroy: jest.fn() })) }));
jest.mock('@/application/database-yjs', () => ({
  usePrimaryFieldId: () => 'title',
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
    i18n: { resolvedLanguage: 'fa' },
    t: (key: string, values?: { title: string }) => {
      if (key === 'calendar.settings.noDateTitle') {
        return jest.requireActual('@/@types/translations/fa.json').calendar.settings.noDateTitle;
      }
      return values ? key + ': ' + values.title : key;
    },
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

it('names the open undated calendar popover and localizes the record count', () => {
  render(<NoDateButton emptyEvents={[{ id: 'event-2' } as CalendarEvent]} isWeekView={false} />);
  const trigger = screen.getByRole('button', { name: 'بدون تاریخ (۱)' });

  fireEvent.click(trigger, { detail: 0 });

  expect(screen.getByRole('dialog', { name: 'بدون تاریخ (۱)' }).getAttribute('aria-labelledby')).toBe(trigger.id);
  expect(screen.getByRole('button', { name: 'calendar.settings.openUndatedRecord: پروژه ۲' })).toBeTruthy();
});
