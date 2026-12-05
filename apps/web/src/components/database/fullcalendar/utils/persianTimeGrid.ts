const PERSIAN_CALENDAR = 'fa-IR-u-ca-persian';
const monthAndYear = new Intl.DateTimeFormat(PERSIAN_CALENDAR, { month: 'long', year: 'numeric' });
const weekday = new Intl.DateTimeFormat(PERSIAN_CALENDAR, { weekday: 'long' });
const day = new Intl.DateTimeFormat(PERSIAN_CALENDAR, { day: 'numeric' });

export function usesPersianTimeGrid(language?: string): boolean {
  return /^fa(?:-|$)/i.test(language ?? '');
}

export function calendarTimeGridDayLabel(date: Date, persian: boolean) {
  return {
    dayName: persian ? weekday.format(date) : date.toLocaleDateString('en-US', { weekday: 'short' }),
    dayNumber: persian ? day.format(date) : date.getDate(),
    isWeekend: persian ? date.getDay() === 5 || date.getDay() === 6 : date.getDay() === 0 || date.getDay() === 6,
  };
}

/** FullCalendar's range end is exclusive. Use local calendar days, not a fixed 24h subtraction. */
export function persianTimeGridTitle(start: Date, endExclusive: Date): string {
  const lastDay = new Date(endExclusive);

  lastDay.setDate(lastDay.getDate() - 1);

  const first = monthAndYear.format(start);
  const last = monthAndYear.format(lastDay);

  return first === last ? first : `${first} – ${last}`;
}
