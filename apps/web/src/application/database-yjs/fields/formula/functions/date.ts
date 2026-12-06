import dayjs, { ManipulateType, OpUnitType } from 'dayjs';
import advancedFormat from 'dayjs/plugin/advancedFormat';
import dayOfYear from 'dayjs/plugin/dayOfYear';
import isoWeek from 'dayjs/plugin/isoWeek';
import quarterOfYear from 'dayjs/plugin/quarterOfYear';
import weekOfYear from 'dayjs/plugin/weekOfYear';
import weekYear from 'dayjs/plugin/weekYear';

import { normalizeDecimalDigits } from '@/utils/persian-number';

import { asDate, asNumber, asText } from '../coerce';
import { FormulaError, SourcePosition } from '../errors';
import { FormulaFunctionSpec } from '../registry';
import { date, EMPTY, FormulaDate, FormulaValue, num, text } from '../values';

dayjs.extend(advancedFormat);
dayjs.extend(dayOfYear);
dayjs.extend(isoWeek);
dayjs.extend(quarterOfYear);
dayjs.extend(weekOfYear);
dayjs.extend(weekYear);

/** Parse extended calendar dates while refusing overflow instead of moving a deadline. */
function parseIsoCalendarDate(source: string): FormulaDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?(Z|[+-]\d{2}:?\d{2})?)?$/i.exec(source);

  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, fraction, zone] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText ?? 0);
  const minute = Number(minuteText ?? 0);
  const second = Number(secondText ?? 0);
  const millis = Number((fraction ?? '').padEnd(3, '0').slice(0, 3));
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthDays = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];

  if (!monthDays || day < 1 || day > monthDays || hour > 24 || minute > 59 || second > 59 ||
      (hour === 24 && (minute || second || /[1-9]/.test(fraction ?? '')))) return null;

  const value = new Date(0);

  if (zone) {
    value.setUTCFullYear(year, month - 1, day);
    value.setUTCHours(hour, minute, second, millis);
    let offset = 0;

    if (zone.toUpperCase() !== 'Z') {
      const digits = zone.replace(':', '');
      const offsetHours = Number(digits.slice(1, 3));
      const offsetMinutes = Number(digits.slice(3, 5));

      if (offsetHours > 23 || offsetMinutes > 59) return null;
      offset = (digits[0] === '-' ? -1 : 1) * (offsetHours * 60 + offsetMinutes);
    }

    return { start: value.getTime() - offset * 60_000, includeTime: true };
  }

  // Unzoned inputs are local, including date-only values. setFullYear avoids
  // the JS numeric Date constructor mapping years 0000–0099 into the 1900s.
  value.setFullYear(year, month - 1, day);
  value.setHours(hour, minute, second, millis);
  return { start: value.getTime(), includeTime: hourText !== undefined };
}

const UNITS: Record<string, ManipulateType> = {
  year: 'year',
  years: 'year',
  quarter: 'quarter' as ManipulateType,
  quarters: 'quarter' as ManipulateType,
  month: 'month',
  months: 'month',
  week: 'week',
  weeks: 'week',
  day: 'day',
  days: 'day',
  hour: 'hour',
  hours: 'hour',
  minute: 'minute',
  minutes: 'minute',
  second: 'second',
  seconds: 'second',
};

function ordinal(value: number): string {
  const tens = value % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][value % 10] ?? 'th';

  return `${value}${suffix}`;
}

/**
 * Formats with Notion's Moment-style tokens. dayjs covers most of them; the
 * ones it lacks (`Y`, day of year, `E`/`e` weekdays) become bracketed literals.
 */
export function formatMomentDate(value: dayjs.Dayjs, pattern: string): string {
  const translated = pattern.replace(/\[[^\]]*]|YYYY|YY|Y|DDDD|DDDo|DDD|Wo|E|e/g, (token) => {
    switch (token) {
      case 'Y':
        return `[${value.year()}]`;
      case 'DDD':
        return `[${value.dayOfYear()}]`;
      case 'DDDD':
        return `[${String(value.dayOfYear()).padStart(3, '0')}]`;
      case 'DDDo':
        return `[${ordinal(value.dayOfYear())}]`;
      case 'Wo':
        return `[${ordinal(value.isoWeek())}]`;
      case 'E':
        return `[${value.isoWeekday()}]`;
      case 'e':
        return `[${value.day()}]`;
      default:
        return token;
    }
  });

  return value.format(translated);
}

export const DATE_UNITS = ['years', 'quarters', 'months', 'weeks', 'days', 'hours', 'minutes'];

function parseUnit(value: FormulaValue, position: SourcePosition): ManipulateType {
  const unit = UNITS[asText(value).trim().toLowerCase()];

  if (!unit) {
    throw new FormulaError(`Unknown date unit "${asText(value)}"; use one of ${DATE_UNITS.join(', ')}`, position);
  }

  return unit;
}

function visibleDateStart(value: FormulaDate): dayjs.Dayjs {
  const start = dayjs(value.start);

  return value.includeTime ? start : start.startOf('day');
}

function dateComponent(
  name: string,
  description: string,
  example: string,
  result: string,
  compute: (value: dayjs.Dayjs) => number
): FormulaFunctionSpec {
  return {
    name,
    category: 'date',
    signature: `${name}(date)`,
    description,
    examples: [{ expression: example, result }],
    params: [{ name: 'date', type: 'date' }],
    returnType: 'number',
    impl: ([value], _ctx, _nodes, position) => {
      const parsed = asDate(value, position);

      return parsed === null ? EMPTY : num(compute(visibleDateStart(parsed)));
    },
  };
}

function shift(value: FormulaDate, amount: number, unit: ManipulateType, sign: 1 | -1): FormulaValue {
  const move = (instant: number) => {
    const base = dayjs(instant);

    return (value.includeTime ? base : base.startOf('day')).add(sign * amount, unit);
  };
  // Hidden stored times aren't part of a date-only value. A sub-day shift
  // materializes time, starting from local midnight rather than the hidden time.
  const start = move(value.start);
  const end = value.end === undefined ? undefined : move(value.end);

  if (!start.isValid() || (end && !end.isValid())) return EMPTY;

  return date({
    start: start.valueOf(),
    end: end?.valueOf(),
    includeTime: value.includeTime || unit === 'hour' || unit === 'minute' || unit === 'second',
  });
}

export const dateFunctions: FormulaFunctionSpec[] = [
  {
    name: 'now',
    category: 'date',
    signature: 'now()',
    description: 'Returns the current date and time.',
    examples: [{ expression: 'now()', result: 'the current date and time' }],
    params: [],
    returnType: 'date',
    impl: (_args, ctx) => date({ start: ctx.now(), includeTime: true }),
  },
  {
    name: 'today',
    category: 'date',
    signature: 'today()',
    description: 'Returns the current date, without a time.',
    examples: [{ expression: 'today()', result: "today's date" }],
    params: [],
    returnType: 'date',
    impl: (_args, ctx) => date({ start: dayjs(ctx.now()).startOf('day').valueOf(), includeTime: false }),
  },
  {
    name: 'timestamp',
    category: 'date',
    signature: 'timestamp(date)',
    description: 'Returns the number of milliseconds since January 1, 1970 for the date.',
    examples: [{ expression: 'timestamp(parseDate("1970-01-02"))', result: '86400000 (in UTC)' }],
    params: [{ name: 'date', type: 'date' }],
    returnType: 'number',
    impl: ([value], _ctx, _nodes, position) => {
      const parsed = asDate(value, position);

      return parsed === null ? EMPTY : num(parsed.start);
    },
  },
  {
    name: 'fromTimestamp',
    category: 'date',
    signature: 'fromTimestamp(number)',
    description: 'Converts a Unix timestamp in milliseconds to a date, discarding seconds and milliseconds.',
    examples: [{ expression: 'fromTimestamp(0)', result: 'January 1, 1970' }],
    params: [{ name: 'number', type: 'number' }],
    returnType: 'date',
    impl: ([value], _ctx, _nodes, position) => {
      if (value.type === 'empty') return EMPTY;
      const timestamp = new Date(asNumber(value, position)).getTime();

      if (!Number.isFinite(timestamp)) return EMPTY;
      // Use the start of the actual UTC minute, including before the epoch.
      // Local setSeconds() can jump to an earlier instant in a repeated DST hour.
      const start = Math.floor(timestamp / 60_000) * 60_000;

      return date({ start, includeTime: true });
    },
  },
  dateComponent('minute', 'Returns the minute of the date, from 0 to 59.', 'minute(now())', '0 to 59', (value) => value.minute()),
  dateComponent('hour', 'Returns the hour of the date, from 0 to 23.', 'hour(now())', '0 to 23', (value) => value.hour()),
  dateComponent(
    'day',
    'Returns the day of the week, from 1 (Monday) to 7 (Sunday).',
    'day(parseDate("2024-01-01"))',
    '1',
    (value) => value.isoWeekday()
  ),
  dateComponent('date', 'Returns the day of the month, from 1 to 31.', 'date(parseDate("2024-01-15"))', '15', (value) => value.date()),
  dateComponent('week', 'Returns the ISO week of the year, from 1 to 53.', 'week(parseDate("2024-01-01"))', '1', (value) => value.isoWeek()),
  dateComponent('month', 'Returns the month of the date, from 1 to 12.', 'month(parseDate("2024-03-01"))', '3', (value) => value.month() + 1),
  dateComponent('year', 'Returns the year of the date.', 'year(parseDate("2024-03-01"))', '2024', (value) => value.year()),
  {
    name: 'dateAdd',
    category: 'date',
    signature: 'dateAdd(date, amount, unit)',
    description: 'Adds time to a date. Units: "years", "quarters", "months", "weeks", "days", "hours", "minutes".',
    examples: [{ expression: 'dateAdd(prop("Start"), 2, "weeks")', result: 'two weeks after Start' }],
    params: [
      { name: 'date', type: 'date' },
      { name: 'amount', type: 'number' },
      { name: 'unit', type: 'text' },
    ],
    returnType: 'date',
    impl: ([value, amount, unit], _ctx, _nodes, position) => {
      const parsed = asDate(value, position);

      if (parsed === null) return EMPTY;
      return shift(parsed, asNumber(amount, position), parseUnit(unit, position), 1);
    },
  },
  {
    name: 'dateSubtract',
    category: 'date',
    signature: 'dateSubtract(date, amount, unit)',
    description: 'Subtracts time from a date. Units: "years", "quarters", "months", "weeks", "days", "hours", "minutes".',
    examples: [{ expression: 'dateSubtract(now(), 1, "months")', result: 'one month ago' }],
    params: [
      { name: 'date', type: 'date' },
      { name: 'amount', type: 'number' },
      { name: 'unit', type: 'text' },
    ],
    returnType: 'date',
    impl: ([value, amount, unit], _ctx, _nodes, position) => {
      const parsed = asDate(value, position);

      if (parsed === null) return EMPTY;
      return shift(parsed, asNumber(amount, position), parseUnit(unit, position), -1);
    },
  },
  {
    name: 'dateBetween',
    category: 'date',
    signature: 'dateBetween(date1, date2, unit)',
    description: 'Returns the time between two dates in the given unit (date1 minus date2), rounded toward zero.',
    examples: [{ expression: 'dateBetween(prop("Due"), now(), "days")', result: 'days until Due' }],
    params: [
      { name: 'date1', type: 'date' },
      { name: 'date2', type: 'date' },
      { name: 'unit', type: 'text' },
    ],
    returnType: 'number',
    impl: ([a, b, unit], _ctx, _nodes, position) => {
      const first = asDate(a, position);
      const second = asDate(b, position);

      if (first === null || second === null) return EMPTY;
      // Date-only cells may retain hidden times; compare them at local midnight.
      const firstStart = visibleDateStart(first);
      const secondStart = visibleDateStart(second);

      return num(firstStart.diff(secondStart, parseUnit(unit, position) as OpUnitType));
    },
  },
  {
    name: 'dateRange',
    category: 'date',
    signature: 'dateRange(start, end)',
    description: 'Creates a date range from a start date and an end date.',
    examples: [{ expression: 'dateRange(prop("Start"), prop("End"))', result: 'Start → End' }],
    params: [
      { name: 'start', type: 'date' },
      { name: 'end', type: 'date' },
    ],
    returnType: 'date',
    impl: ([a, b], _ctx, _nodes, position) => {
      const start = asDate(a, position);
      const end = asDate(b, position);

      if (start === null) return EMPTY;
      if (end === null) return date({ start: start.start, includeTime: start.includeTime });
      if (start.includeTime === end.includeTime) {
        return date({ start: start.start, end: end.start, includeTime: start.includeTime });
      }

      // A mixed range shows times at both ends. Don't expose a hidden clock
      // from its date-only endpoint just because the other endpoint is timed.
      return date({
        start: visibleDateStart(start).valueOf(),
        end: visibleDateStart(end).valueOf(),
        includeTime: true,
      });
    },
  },
  {
    name: 'dateStart',
    category: 'date',
    signature: 'dateStart(dateRange)',
    description: 'Returns the start of a date range.',
    examples: [{ expression: 'dateStart(prop("Sprint"))', result: 'the first day of Sprint' }],
    params: [{ name: 'dateRange', type: 'date' }],
    returnType: 'date',
    impl: ([value], _ctx, _nodes, position) => {
      const parsed = asDate(value, position);

      return parsed === null ? EMPTY : date({ start: parsed.start, includeTime: parsed.includeTime });
    },
  },
  {
    name: 'dateEnd',
    category: 'date',
    signature: 'dateEnd(dateRange)',
    description: 'Returns the end of a date range, or the date itself when it has no end.',
    examples: [{ expression: 'dateEnd(prop("Sprint"))', result: 'the last day of Sprint' }],
    params: [{ name: 'dateRange', type: 'date' }],
    returnType: 'date',
    impl: ([value], _ctx, _nodes, position) => {
      const parsed = asDate(value, position);

      return parsed === null ? EMPTY : date({ start: parsed.end ?? parsed.start, includeTime: parsed.includeTime });
    },
  },
  {
    name: 'parseDate',
    category: 'date',
    signature: 'parseDate(text)',
    description: 'Parses a Gregorian ISO 8601 date, including text written with Persian or Arabic-Indic digits. Not a Jalali date converter.',
    examples: [
      { expression: 'parseDate("2024-03-01")', result: 'March 1, 2024' },
      { expression: 'parseDate("۲۰۲۴-۰۳-۰۱")', result: '2024-03-01' },
    ],
    params: [{ name: 'text', type: 'text' }],
    returnType: 'date',
    impl: ([value], ctx, _nodes, position) => {
      const source = asText(value);

      ctx.consumeWork(source.length, position);
      const parsed = parseIsoCalendarDate(normalizeDecimalDigits(source.trim()));

      return parsed ? date(parsed) : EMPTY;
    },
  },
  {
    name: 'formatDate',
    category: 'date',
    signature: 'formatDate(date, format)',
    description:
      'Formats a date as text. Tokens: YYYY, Y, MM, MMM, MMMM, D, DD, Do, DDD, ddd, dddd, E, H, HH, h, hh, mm, ss, A, Q, w, wo, W, Wo, X, x. Wrap literal text in [brackets].',
    examples: [
      { expression: 'formatDate(parseDate("2024-03-01"), "MMM D, YYYY")', result: '"Mar 1, 2024"' },
      { expression: 'formatDate(now(), "[Week] W")', result: '"Week 10"' },
    ],
    params: [
      { name: 'date', type: 'date' },
      { name: 'format', type: 'text' },
    ],
    returnType: 'text',
    impl: ([value, pattern], _ctx, _nodes, position) => {
      const parsed = asDate(value, position);

      return parsed === null ? text('') : text(formatMomentDate(visibleDateStart(parsed), asText(pattern)));
    },
  },
];
