export type SearchCalendar = 'gregory' | 'persian';
const DAY_MS = 86400000;

function asciiDigits(text: string) {
  return text.replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) -
    (digit.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
}

function localDayFromUtcDay(day: number) {
  const utc = new Date(day * DAY_MS);
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
}

/** Strictly validate calendar dates rather than accepting JS date rollover.
 * Intl supplies Persian leap-year and month-length rules. Search UTC days,
 * then convert the Gregorian date to a local calendar-day boundary. */
export function parseSearchDay(input: string, calendar: SearchCalendar): Date | undefined {
  const match = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(asciiDigits(input.trim()));
  if (!match) return;
  const [year, month, day] = match.slice(1).map(Number);
  if (year < 100 || year > 9377 || month < 1 || month > 12 || day < 1 || day > 31) return;
  if (calendar === 'gregory') {
    const value = new Date(year, month - 1, day);
    if (value.getFullYear() === year && value.getMonth() === month - 1 && value.getDate() === day) return value;
    return;
  }
  try {
    const formatter = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', {
      year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC',
    });
    if (formatter.resolvedOptions().calendar !== 'persian') return;
    const target = year * 10000 + month * 100 + day;
    let low = Math.floor(Date.UTC(year + 620, 0, 1) / DAY_MS);
    let high = Math.floor(Date.UTC(year + 623, 0, 1) / DAY_MS);
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      const parts = formatter.formatToParts(new Date(middle * DAY_MS));
      const part = (key: 'year' | 'month' | 'day') => Number(parts.find(item => item.type === key)?.value);
      const value = part('year') * 10000 + part('month') * 100 + part('day');
      if (!Number.isFinite(value)) return;
      if (value === target) return localDayFromUtcDay(middle);
      if (value < target) low = middle + 1;
      else high = middle - 1;
    }
  } catch {
    // Older engines without the Persian calendar must not invent a date.
  }
}

export function customSearchDateBounds(from: string, to: string, calendar: SearchCalendar) {
  const start = parseSearchDay(from, calendar);
  const end = parseSearchDay(to, calendar);
  if (!start || !end || start.getTime() > end.getTime()) return;
  const exclusiveEnd = new Date(end);
  exclusiveEnd.setDate(exclusiveEnd.getDate() + 1);
  return { start: start.getTime(), end: exclusiveEnd.getTime() };
}
