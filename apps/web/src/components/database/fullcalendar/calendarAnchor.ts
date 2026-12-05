const anchorPrefix = 'hambaft.calendar-anchor.v1:';

export function calendarAnchorKey(accountId?: string, workspaceId?: string, viewId?: string): string | undefined {
  return accountId && workspaceId && viewId
    ? anchorPrefix + JSON.stringify([accountId, workspaceId, viewId])
    : undefined;
}

export function formatCalendarAnchor(date: Date): string | undefined {
  const year = date.getFullYear();
  if (!Number.isFinite(date.getTime()) || year < 1 || year > 9999) return undefined;

  return [
    String(year).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export function parseCalendarAnchor(value: string | null): Date | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [year, month, day] = value.split('-').map(Number);
  const localDate = new Date(2000, 0, 1, 12);

  // Local civil date, not UTC midnight. Noon survives ordinary DST transitions.
  localDate.setFullYear(year, month - 1, day);
  return formatCalendarAnchor(localDate) === value ? localDate : undefined;
}

export function readCalendarAnchor(key?: string): Date | undefined {
  if (!key || typeof window === 'undefined') return undefined;
  try {
    return parseCalendarAnchor(window.localStorage.getItem(key));
  } catch {
    return undefined;
  }
}

export function rememberCalendarAnchor(key: string | undefined, date: Date): void {
  if (!key || typeof window === 'undefined') return;
  const value = formatCalendarAnchor(date);
  if (!value) return;

  try {
    const storage = window.localStorage;
    if (storage.getItem(key) !== value) storage.setItem(key, value);
  } catch {
    // Calendar navigation still works when storage is disabled or full.
  }
}
