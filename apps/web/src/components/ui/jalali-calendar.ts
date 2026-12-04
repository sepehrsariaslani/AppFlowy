import { getPersianDateParts } from '@/utils/time';
import { parseSearchDay } from '@/components/app/search/search-calendar';

export interface JalaliCalendarDay {
  date: Date;
  day: number;
  outside: boolean;
}

export function jalaliMonthStart(date: Date): Date {
  const { year, month } = getPersianDateParts(date);
  const start = parseSearchDay(`${year}/${month}/1`, 'persian');

  if (!start) throw new RangeError('The Persian calendar is not available in this browser.');
  return start;
}

export function changeJalaliMonth(date: Date, amount: number): Date {
  const { year, month } = getPersianDateParts(date);
  const absoluteMonth = year * 12 + month - 1 + amount;
  const nextYear = Math.floor(absoluteMonth / 12);
  const nextMonth = (absoluteMonth % 12) + 1;
  const start = parseSearchDay(`${nextYear}/${nextMonth}/1`, 'persian');

  if (!start) throw new RangeError('The Persian calendar is not available in this browser.');
  return start;
}

export function moveJalaliMonth(date: Date, amount: number): Date {
  const day = getPersianDateParts(date).day;
  const target = changeJalaliMonth(date, amount);
  const targetParts = getPersianDateParts(target);
  const cursor = new Date(target);
  let daysInMonth = 0;
  let cursorParts = getPersianDateParts(cursor);

  while (cursorParts.year === targetParts.year && cursorParts.month === targetParts.month) {
    daysInMonth += 1;
    cursor.setDate(cursor.getDate() + 1);
    cursorParts = getPersianDateParts(cursor);
  }

  target.setDate(target.getDate() + Math.min(day, daysInMonth) - 1);
  return target;
}

export function getJalaliMonthRange(date: Date, weekStartsOn = 6) {
  const monthStart = jalaliMonthStart(date);
  const nextMonthStart = changeJalaliMonth(monthStart, 1);
  const daysBefore = (monthStart.getDay() - weekStartsOn + 7) % 7;
  const daysAfter = (weekStartsOn - nextMonthStart.getDay() + 7) % 7;
  const start = new Date(monthStart);
  const end = new Date(nextMonthStart);

  start.setDate(start.getDate() - daysBefore);
  end.setDate(end.getDate() + daysAfter);
  return { start, end };
}

export function getJalaliCalendarDays(date: Date, weekStartsOn = 6): JalaliCalendarDay[] {
  const start = jalaliMonthStart(date);
  const { year, month } = getPersianDateParts(start);
  const daysInMonth: Date[] = [];
  const cursor = new Date(start);

  while (getPersianDateParts(cursor).month === month && getPersianDateParts(cursor).year === year) {
    daysInMonth.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }

  const firstOffset = (start.getDay() - weekStartsOn + 7) % 7;
  const count = Math.ceil((firstOffset + daysInMonth.length) / 7) * 7;
  const gridStart = new Date(start);

  gridStart.setDate(gridStart.getDate() - firstOffset);

  return Array.from({ length: count }, (_, index) => {
    const dayDate = new Date(gridStart);

    dayDate.setDate(gridStart.getDate() + index);
    const parts = getPersianDateParts(dayDate);

    return { date: dayDate, day: parts.day, outside: parts.month !== month || parts.year !== year };
  });
}

export function getJalaliWeekdayLabels(locale: string, weekStartsOn = 6): string[] {
  const firstSunday = new Date(2023, 0, 1);

  return Array.from({ length: 7 }, (_, index) => {
    const weekday = (weekStartsOn + index) % 7;

    firstSunday.setDate(1 + weekday);
    return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(firstSunday);
  });
}
