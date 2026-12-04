import { getPersianDateParts } from '@/utils/time';

import {
  changeJalaliMonth,
  getJalaliCalendarDays,
  getJalaliMonthRange,
  jalaliMonthStart,
  moveJalaliMonth,
} from '../jalali-calendar';

describe('Jalali calendar grid', () => {
  it('builds the selected Jalali month while retaining Gregorian Date values', () => {
    const selected = new Date(2026, 11, 4, 12);
    const start = jalaliMonthStart(selected);
    const days = getJalaliCalendarDays(selected, 6);
    const monthDays = days.filter((day) => !day.outside);

    expect(getPersianDateParts(selected)).toEqual({ year: 1405, month: 9, day: 13 });
    expect(getPersianDateParts(start)).toEqual({ year: 1405, month: 9, day: 1 });
    expect(monthDays).toHaveLength(30);
    expect(monthDays[0].day).toBe(1);
    expect(monthDays.at(-1)?.day).toBe(30);
    expect(selected.getFullYear()).toBe(2026);
  });

  it('navigates months using Persian month and year boundaries', () => {
    const next = changeJalaliMonth(new Date(2026, 11, 4), 1);
    const previous = changeJalaliMonth(new Date(2026, 11, 4), -1);

    expect(getPersianDateParts(next)).toEqual({ year: 1405, month: 10, day: 1 });
    expect(getPersianDateParts(previous)).toEqual({ year: 1405, month: 8, day: 1 });
  });

  it('preserves the Jalali day when navigating months and aligns month ranges to Saturday', () => {
    const date = new Date(2026, 11, 21);
    const nextMonth = moveJalaliMonth(date, 1);
    const range = getJalaliMonthRange(date, 6);

    expect(getPersianDateParts(nextMonth)).toEqual({ year: 1405, month: 10, day: 30 });
    expect(range.start.getDay()).toBe(6);
    expect(range.end.getDay()).toBe(6);
    expect(getPersianDateParts(range.start).day).toBe(30);
    expect(getPersianDateParts(range.end).day).toBe(5);
  });
});
