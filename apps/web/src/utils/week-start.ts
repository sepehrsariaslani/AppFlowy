import { usesPersianCalendar } from '@/utils/time';

export type WeekStart = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** A saved choice wins, including Sunday (0); an absent/invalid choice follows the locale. */
export function resolveWeekStart(value: unknown, locale?: string): WeekStart {
  if ((typeof value === 'number' || typeof value === 'string') && value !== '') {
    const day = Number(value);

    if (Number.isInteger(day) && day >= 0 && day <= 6) return day as WeekStart;
  }

  return usesPersianCalendar(locale) ? 6 : 0;
}
