import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

import CalendarLayoutSettings from '../CalendarLayoutSettings';

const mockUpdate = jest.fn();

jest.mock('@/application/database-yjs', () => ({
  FieldType: { DateTime: 2, LastEditedTime: 3, CreatedTime: 4 },
  useCalendarLayoutSetting: () => ({ firstDayOfWeek: 0 }),
  usePropertiesSelector: () => ({ properties: [] }),
}));
jest.mock('@/application/database-yjs/dispatch', () => ({ useUpdateCalendarSetting: () => mockUpdate }));
jest.mock('@/i18n/useAppLocale', () => ({ useAppLocale: () => 'fa-IR' }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/database/components/field', () => ({ FieldDisplay: () => null }));
jest.mock('@/components/ui/dropdown-menu', () => {
  const Container = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  return {
    DropdownMenuSub: Container, DropdownMenuSubTrigger: Container, DropdownMenuPortal: Container,
    DropdownMenuSubContent: Container, DropdownMenuLabel: Container, DropdownMenuSeparator: Container,
    DropdownMenuItemTick: () => null,
    DropdownMenuItem: ({ children, onSelect }: { children: ReactNode; onSelect: (event: { preventDefault: () => void }) => void }) =>
      <button onClick={() => onSelect({ preventDefault: () => undefined })}>{children}</button>,
  };
});

it('offers all weekdays in Persian order and saves Saturday for this calendar', () => {
  render(<CalendarLayoutSettings />);
  const days = screen.getAllByRole('button');
  const saturday = new Intl.DateTimeFormat('fa-IR', { weekday: 'short' }).format(new Date(2026, 11, 5));

  expect(days).toHaveLength(7);
  expect(days[0].textContent).toContain(saturday);
  fireEvent.click(days[0]);
  expect(mockUpdate).toHaveBeenCalledWith({ firstDayOfWeek: 6 });
});
