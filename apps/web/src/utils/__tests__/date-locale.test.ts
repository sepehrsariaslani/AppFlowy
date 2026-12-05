import { formatDateForLocale, getPersianDateParts } from '@/utils/time';

describe('Persian calendar display', () => {
  const date = new Date(2026, 11, 4, 12);

  it('formats the calendar month and year in Jalali with Persian digits', () => {
    expect(formatDateForLocale(date, 'MMMM YYYY', 'fa')).toBe('آذر ۱۴۰۵');
  });

  it('formats a Jalali numeric date without changing the Gregorian date value', () => {
    expect(formatDateForLocale(date, 'YYYY-MM-DD', 'fa')).toBe('۱۴۰۵/۰۹/۱۳');
    expect(getPersianDateParts(date)).toEqual({ year: 1405, month: 9, day: 13 });
    expect(date.getFullYear()).toBe(2026);
  });

  it('keeps the existing Gregorian format for English', () => {
    expect(formatDateForLocale(date, 'MMMM YYYY', 'en-US')).toBe('December 2026');
  });
});
