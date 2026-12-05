/**
 * Timeline scale presets.
 *
 * The preset shape (a column unit + step, a column width, upper/lower header
 * label formatters, a snap unit and a padding chunk) is adapted from
 * frappe/gantt's `DEFAULT_VIEW_MODES` (MIT, Copyright (c) 2024 Frappe
 * Technologies Pvt. Ltd.). The seven presets themselves mirror Notion's
 * timeline zoom menu: Hours, Day, Week, Bi-week, Month, Quarter, Year.
 */
import dayjs from 'dayjs';

import { TimelineLayout } from '@/application/database-yjs';
import { formatDateForLocale, getPersianDateParts, usesPersianCalendar } from '@/utils/time';

export type TimelineUnit = 'hour' | 'day';

export type TimelineGridLines = 'column' | 'week' | 'month';

/** How the single header row is drawn: one label per column, or one per band segment. */
export type TimelineHeaderMode = 'cells' | 'segments';

export interface TimelineScalePreset {
  zoom: TimelineLayout;
  /** i18n key under `timeline.zoom` and its English fallback. */
  labelKey: string;
  label: string;
  /** Unit each column represents. Hour presets position bars by wall-clock time. */
  unit: TimelineUnit;
  /** Pixel width of a single column. */
  columnWidth: number;
  /** Columns added on each side when the range is first built or extended. */
  chunkColumns: number;
  /** Columns scrolled by the ‹ › steppers. */
  stepColumns: number;
  /** How far drag/resize snaps, in minutes. */
  snapMinutes: number;
  /**
   * Toolbar title for the date at the left edge of the viewport, and the label
   * of a band segment (a day for hour presets, a month otherwise).
   */
  upperText: (segmentStart: Date, appLocale?: string) => string;
  /** Label for a column cell; empty string hides the cell label. */
  lowerText: (columnStart: Date, firstDayOfWeek: number, use24Hour: boolean, appLocale?: string) => string;
  /** Whether the header row shows per-column labels or per-segment labels. */
  headerMode: TimelineHeaderMode;
  /** Which columns get a gridline; coarse presets only draw week or month lines. */
  gridLines: TimelineGridLines;
  /** Whether weekend columns are shaded. */
  shadeWeekends: boolean;
}

const HOUR_UPPER = (segmentStart: Date, locale?: string) => formatDateForLocale(segmentStart, 'ddd, MMM D', locale);
const DAY_UPPER = (segmentStart: Date, locale?: string) => formatDateForLocale(segmentStart, 'MMMM D, YYYY', locale);
const MONTH_UPPER = (segmentStart: Date, locale?: string) => formatDateForLocale(segmentStart, 'MMMM YYYY', locale);
/** Hour labels follow the user's 12/24-hour preference, as the calendar's time grid does. */
const HOUR_LOWER = (columnStart: Date, _firstDayOfWeek: number, use24Hour: boolean, locale?: string) =>
  formatDateForLocale(columnStart, use24Hour ? 'HH:mm' : 'h A', locale);
/** Day number, with the month named on the first of each month so boundaries read while scrolling. */
const isMonthStart = (date: Date, locale?: string) => {
  const isPersianCalendar = usesPersianCalendar(locale);

  return isPersianCalendar ? getPersianDateParts(date).day === 1 : date.getDate() === 1;
};

const DAY_NUMBER = (columnStart: Date, _firstDayOfWeek: number, _use24Hour: boolean, locale?: string) =>
  formatDateForLocale(columnStart, isMonthStart(columnStart, locale) ? 'MMM D' : 'D', locale);
/** Calendar week-header style: weekday name and day number. */
const WEEKDAY_AND_DAY = (columnStart: Date, _firstDayOfWeek: number, _use24Hour: boolean, locale?: string) =>
  formatDateForLocale(columnStart, isMonthStart(columnStart, locale) ? 'ddd MMM D' : 'ddd D', locale);
const SHORT_WEEKDAY_AND_DAY = (columnStart: Date, _firstDayOfWeek: number, _use24Hour: boolean, locale?: string) =>
  formatDateForLocale(columnStart, 'dd D', locale);

export const TIMELINE_SCALE_PRESETS: Record<TimelineLayout, TimelineScalePreset> = {
  [TimelineLayout.Hours]: {
    zoom: TimelineLayout.Hours,
    labelKey: 'timeline.zoom.hours',
    label: 'Hours',
    unit: 'hour',
    columnWidth: 60,
    chunkColumns: 24 * 7,
    stepColumns: 6,
    snapMinutes: 15,
    upperText: HOUR_UPPER,
    lowerText: HOUR_LOWER,
    headerMode: 'cells',
    gridLines: 'column',
    shadeWeekends: true,
  },
  [TimelineLayout.Day]: {
    zoom: TimelineLayout.Day,
    labelKey: 'timeline.zoom.day',
    label: 'Day',
    unit: 'hour',
    columnWidth: 88,
    chunkColumns: 24 * 7,
    stepColumns: 24,
    snapMinutes: 15,
    upperText: DAY_UPPER,
    lowerText: HOUR_LOWER,
    headerMode: 'cells',
    gridLines: 'column',
    shadeWeekends: true,
  },
  [TimelineLayout.Week]: {
    zoom: TimelineLayout.Week,
    labelKey: 'timeline.zoom.week',
    label: 'Week',
    unit: 'day',
    columnWidth: 140,
    chunkColumns: 28,
    stepColumns: 7,
    snapMinutes: 24 * 60,
    upperText: MONTH_UPPER,
    lowerText: WEEKDAY_AND_DAY,
    headerMode: 'cells',
    gridLines: 'column',
    shadeWeekends: true,
  },
  [TimelineLayout.BiWeek]: {
    zoom: TimelineLayout.BiWeek,
    labelKey: 'timeline.zoom.biWeek',
    label: 'Bi-week',
    unit: 'day',
    columnWidth: 70,
    chunkColumns: 42,
    stepColumns: 14,
    snapMinutes: 24 * 60,
    upperText: MONTH_UPPER,
    lowerText: SHORT_WEEKDAY_AND_DAY,
    headerMode: 'cells',
    gridLines: 'column',
    shadeWeekends: true,
  },
  [TimelineLayout.Month]: {
    zoom: TimelineLayout.Month,
    labelKey: 'timeline.zoom.month',
    label: 'Month',
    unit: 'day',
    columnWidth: 36,
    chunkColumns: 62,
    stepColumns: 30,
    snapMinutes: 24 * 60,
    upperText: MONTH_UPPER,
    lowerText: DAY_NUMBER,
    headerMode: 'cells',
    gridLines: 'column',
    shadeWeekends: true,
  },
  [TimelineLayout.Quarter]: {
    zoom: TimelineLayout.Quarter,
    labelKey: 'timeline.zoom.quarter',
    label: 'Quarter',
    unit: 'day',
    columnWidth: 12,
    chunkColumns: 120,
    stepColumns: 90,
    snapMinutes: 24 * 60,
    upperText: MONTH_UPPER,
    // One label per week start; the first week of a month names the month.
    lowerText: (columnStart, firstDayOfWeek, _use24Hour, locale) => {
      const isPersianCalendar = usesPersianCalendar(locale);
      const dayOfMonth = isPersianCalendar ? getPersianDateParts(columnStart).day : columnStart.getDate();

      return columnStart.getDay() === firstDayOfWeek
        ? formatDateForLocale(columnStart, dayOfMonth <= 7 ? 'MMM D' : 'D', locale)
        : '';
    },
    headerMode: 'cells',
    gridLines: 'week',
    shadeWeekends: true,
  },
  [TimelineLayout.Year]: {
    zoom: TimelineLayout.Year,
    labelKey: 'timeline.zoom.year',
    label: 'Year',
    unit: 'day',
    columnWidth: 4,
    chunkColumns: 365,
    stepColumns: 365,
    snapMinutes: 24 * 60,
    upperText: (segmentStart, locale) => formatDateForLocale(segmentStart, 'MMM YYYY', locale),
    lowerText: () => '',
    headerMode: 'segments',
    gridLines: 'month',
    shadeWeekends: false,
  },
};

const PERSIAN_LOCALE = 'fa-IR-u-ca-persian';
const persianNumericDay = new Intl.DateTimeFormat(PERSIAN_LOCALE, { day: 'numeric', numberingSystem: 'latn' });
const persianDay = new Intl.DateTimeFormat(PERSIAN_LOCALE, { day: 'numeric' });
const persianMonthDay = new Intl.DateTimeFormat(PERSIAN_LOCALE, { month: 'short', day: 'numeric' });
const persianWeekdayDay = new Intl.DateTimeFormat(PERSIAN_LOCALE, { weekday: 'short', day: 'numeric' });
const persianWeekdayMonthDay = new Intl.DateTimeFormat(PERSIAN_LOCALE, { weekday: 'short', month: 'short', day: 'numeric' });
const persianFullDate = new Intl.DateTimeFormat(PERSIAN_LOCALE, { year: 'numeric', month: 'long', day: 'numeric' });
const persianHour24 = new Intl.DateTimeFormat(PERSIAN_LOCALE, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const persianTime12 = new Intl.DateTimeFormat(PERSIAN_LOCALE, { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' });
const persianHour12 = new Intl.DateTimeFormat(PERSIAN_LOCALE, { hour: 'numeric', hour12: true });

export function timelineUsesPersianCalendar(language?: string): boolean {
  return /^fa(?:-|$)/i.test(language ?? '');
}

export function timelinePersianEndpoint(date: Date, allDay: boolean, use24Hour: boolean): string {
  const label = persianFullDate.format(date);

  return allDay ? label : `${label} ${(use24Hour ? persianHour24 : persianTime12).format(date)}`;
}

/** Date-only bars store an exclusive visual end, while the tooltip shows the last covered day. */
export function timelinePersianRange(start: Date, endExclusive: Date, allDay: boolean, use24Hour: boolean): string {
  const end = allDay ? dayjs(endExclusive).subtract(1, 'day').toDate() : endExclusive;
  const first = timelinePersianEndpoint(start, allDay, use24Hour);

  if (!dayjs(start).isSame(end, 'day')) {
    return `${first} – ${timelinePersianEndpoint(end, allDay, use24Hour)}`;
  }

  return allDay ? first : `${first} – ${(use24Hour ? persianHour24 : persianTime12).format(end)}`;
}

export function timelinePersianDay(date: Date): number {
  return Number(persianNumericDay.formatToParts(date).find((part) => part.type === 'day')?.value);
}

export function timelineUpperText(preset: TimelineScalePreset, date: Date, persian: boolean): string {
  if (!persian) return preset.upperText(date);
  if (preset.zoom === TimelineLayout.Hours) return persianWeekdayMonthDay.format(date);
  if (preset.zoom === TimelineLayout.Day) return persianFullDate.format(date);
  return formatDateForLocale(date, 'MMMM YYYY', PERSIAN_LOCALE);
}

export function timelineLowerText(
  preset: TimelineScalePreset, date: Date, firstDayOfWeek: number, use24Hour: boolean, persian: boolean
): string {
  if (!persian) return preset.lowerText(date, firstDayOfWeek, use24Hour);
  if (preset.unit === 'hour') return (use24Hour ? persianHour24 : persianHour12).format(date);
  if (preset.headerMode === 'segments') return '';
  if (preset.zoom === TimelineLayout.Quarter && date.getDay() !== firstDayOfWeek) return '';
  const day = timelinePersianDay(date);

  if (preset.zoom === TimelineLayout.Week || preset.zoom === TimelineLayout.BiWeek) {
    return (day === 1 ? persianWeekdayMonthDay : persianWeekdayDay).format(date);
  }

  const named = preset.zoom === TimelineLayout.Quarter ? day <= 7 : day === 1;

  return (named ? persianMonthDay : persianDay).format(date);
}

export const TIMELINE_LAYOUT_ORDER: TimelineLayout[] = [
  TimelineLayout.Hours,
  TimelineLayout.Day,
  TimelineLayout.Week,
  TimelineLayout.BiWeek,
  TimelineLayout.Month,
  TimelineLayout.Quarter,
  TimelineLayout.Year,
];

export function getTimelinePreset(zoom: TimelineLayout): TimelineScalePreset {
  return TIMELINE_SCALE_PRESETS[zoom] ?? TIMELINE_SCALE_PRESETS[TimelineLayout.Month];
}
