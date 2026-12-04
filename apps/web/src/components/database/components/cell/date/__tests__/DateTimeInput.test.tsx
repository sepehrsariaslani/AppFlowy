import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { formatDateForLocale } from '@/utils/time';

import DateTimeInput from '../DateTimeInput';

jest.mock('@/i18n/useAppLocale', () => ({ useAppLocale: () => 'fa-IR-u-ca-persian' }));

afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

// The typed day must not roll over when the base date's day is past the end of the typed month.
it.each([
  ['an empty input on Oct 31', undefined, '09/12/2026', new Date(2026, 8, 12, 12)],
  ['an existing Jan 31 date', new Date(2026, 0, 31, 9, 30), '02/15/2026', new Date(2026, 1, 15, 9, 30)],
])('typing a shorter month keeps the typed date for %s', (_, date, typed, expected) => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 9, 31, 12));
  const onDateChange = jest.fn();

  render(<DateTimeInput date={date} dateFormat='MM/DD/YYYY' timeFormat='HH:mm' onDateChange={onDateChange} />);
  fireEvent.change(screen.getByTestId('datetime-date-input'), { target: { value: typed } });

  expect(onDateChange).toHaveBeenLastCalledWith(expected);
});

it('accepts a Persian digit Jalali date and returns the matching Gregorian Date', () => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 4, 12));
  const onDateChange = jest.fn();

  render(<DateTimeInput dateFormat='YYYY-MM-DD' timeFormat='HH:mm' onDateChange={onDateChange} />);
  fireEvent.change(screen.getByTestId('datetime-date-input'), { target: { value: '۱۴۰۵/۰۹/۱۳' } });

  expect(onDateChange).toHaveBeenLastCalledWith(new Date(2026, 11, 4, 12));
});

it('round-trips the localized Jalali date shown for the selected date format', () => {
  const date = new Date(2026, 11, 4, 12);
  const nextDate = new Date(2026, 11, 5, 12);
  const onDateChange = jest.fn();
  const displayedDate = formatDateForLocale(nextDate, 'MM/DD/YYYY', 'fa-IR-u-ca-persian');

  render(<DateTimeInput date={date} dateFormat='MM/DD/YYYY' timeFormat='HH:mm' onDateChange={onDateChange} />);
  fireEvent.change(screen.getByTestId('datetime-date-input'), { target: { value: displayedDate } });

  expect(onDateChange).toHaveBeenLastCalledWith(nextDate);
});
