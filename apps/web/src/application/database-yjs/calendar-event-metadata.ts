export interface CalendarEventMetadata {
  description: string;
  recurring: boolean;
  recurrenceRule?: string;
  location?: string;
  categories?: string[];
  originalUid?: string;
  conference?: {
    joinUrl: string;
    provider?: 'google-meet' | 'zoom' | 'microsoft-teams' | 'webex' | 'whereby' | 'jitsi' | 'custom';
    meetingId?: string;
    hostUrl?: string;
    password?: string;
  };
}

const RECURRENCE_FREQUENCIES = new Set(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']);
const RECURRENCE_PART_NAMES = new Set([
  'FREQ',
  'INTERVAL',
  'BYDAY',
  'COUNT',
  'UNTIL',
  'BYMONTH',
  'BYMONTHDAY',
  'BYSETPOS',
  'WKST',
]);
const CONFERENCE_PROVIDERS = new Set([
  'google-meet',
  'zoom',
  'microsoft-teams',
  'webex',
  'whereby',
  'jitsi',
  'custom',
]);

export function normalizeCalendarRecurrenceRule(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 512) return undefined;

  const parts = value.trim().toUpperCase().split(';');

  if (!parts.length || parts.some((part) => !part)) return undefined;

  const fields = new Map<string, string>();

  for (const part of parts) {
    const separator = part.indexOf('=');

    if (separator <= 0) return undefined;
    const name = part.slice(0, separator);
    const fieldValue = part.slice(separator + 1);

    if (!RECURRENCE_PART_NAMES.has(name) || !fieldValue || fields.has(name)) return undefined;
    if (!/^[A-Z0-9,+-]+$/.test(fieldValue)) return undefined;
    fields.set(name, fieldValue);
  }

  const frequency = fields.get('FREQ');

  if (!frequency || !RECURRENCE_FREQUENCIES.has(frequency)) return undefined;

  for (const name of ['INTERVAL', 'COUNT']) {
    const fieldValue = fields.get(name);

    if (fieldValue && (!/^\d+$/.test(fieldValue) || Number(fieldValue) < 1 || Number(fieldValue) > 9999)) {
      return undefined;
    }
  }

  if (fields.has('COUNT') && fields.has('UNTIL')) return undefined;

  const weekdays = fields.get('BYDAY');

  if (weekdays && weekdays.split(',').some((day) => !/^(?:[+-]?\d{1,2})?(?:MO|TU|WE|TH|FR|SA|SU)$/.test(day))) {
    return undefined;
  }

  const until = fields.get('UNTIL');

  if (until && !/^\d{8}(?:T\d{6}Z)?$/.test(until)) return undefined;

  const weekdayStart = fields.get('WKST');

  if (weekdayStart && !/^(MO|TU|WE|TH|FR|SA|SU)$/.test(weekdayStart)) return undefined;

  return `FREQ=${frequency}${Array.from(fields.entries())
    .filter(([name]) => name !== 'FREQ')
    .map(([name, fieldValue]) => `;${name}=${fieldValue}`)
    .join('')}`;
}

export function parseCalendarEventMetadata(value: unknown): CalendarEventMetadata {
  let parsed = value;

  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value) as unknown;
    } catch {
      return { description: '', recurring: false };
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { description: '', recurring: false };
  }

  const record = parsed as Record<string, unknown>;
  const rawConference = record.conference && typeof record.conference === 'object' && !Array.isArray(record.conference)
    ? record.conference as Record<string, unknown>
    : undefined;
  const conferenceUrl = typeof rawConference?.joinUrl === 'string' ? rawConference.joinUrl : '';
  let conference: CalendarEventMetadata['conference'];

  try {
    const url = new URL(conferenceUrl);

    if (url.protocol === 'https:' || url.protocol === 'http:') {
      conference = {
        joinUrl: url.toString(),
        ...(typeof rawConference?.provider === 'string' && CONFERENCE_PROVIDERS.has(rawConference.provider)
          ? { provider: rawConference.provider as NonNullable<CalendarEventMetadata['conference']>['provider'] }
          : {}),
        ...(typeof rawConference?.meetingId === 'string' ? { meetingId: rawConference.meetingId } : {}),
        ...(typeof rawConference?.hostUrl === 'string' ? { hostUrl: rawConference.hostUrl } : {}),
        ...(typeof rawConference?.password === 'string' ? { password: rawConference.password } : {}),
      };
    }
  } catch {
    conference = undefined;
  }

  const recurrenceRule = record.recurring === true
    ? normalizeCalendarRecurrenceRule(record.recurrenceRule)
    : undefined;

  return {
    description: typeof record.description === 'string' ? record.description : '',
    recurring: Boolean(recurrenceRule),
    ...(recurrenceRule ? { recurrenceRule } : {}),
    ...(typeof record.location === 'string' && record.location ? { location: record.location } : {}),
    ...(Array.isArray(record.categories)
      ? { categories: record.categories.filter((category): category is string => typeof category === 'string').slice(0, 32) }
      : {}),
    ...(typeof record.originalUid === 'string' && record.originalUid.length <= 512 ? { originalUid: record.originalUid } : {}),
    ...(conference ? { conference } : {}),
  };
}

export function serializeCalendarEventMetadata(value: CalendarEventMetadata): string | undefined {
  const recurrenceRule = value.recurring ? normalizeCalendarRecurrenceRule(value.recurrenceRule) : undefined;

  if (value.recurring && !recurrenceRule) {
    throw new Error('Calendar recurrence rule is invalid');
  }

  const description = value.description;

  const location = value.location?.trim() || undefined;
  const categories = value.categories?.filter((category) => category.trim()).slice(0, 32);
  const originalUid = value.originalUid?.trim().slice(0, 512) || undefined;
  const conference = value.conference?.joinUrl ? parseCalendarEventMetadata({ conference: value.conference }).conference : undefined;

  if (!description && !recurrenceRule && !location && !categories?.length && !originalUid && !conference) return undefined;

  return JSON.stringify({
    ...(description ? { description } : {}),
    ...(recurrenceRule ? { recurring: true, recurrenceRule } : {}),
    ...(location ? { location } : {}),
    ...(categories?.length ? { categories } : {}),
    ...(originalUid ? { originalUid } : {}),
    ...(conference ? { conference } : {}),
  });
}
