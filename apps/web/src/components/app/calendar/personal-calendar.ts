import { Temporal } from 'temporal-polyfill';

import { SelectOptionColor } from '@/application/database-yjs/fields/select-option/select_option.type';
import { getDatabaseContainerView } from '@/application/services/js-services/workspace-database-catalog';
import type { WorkspaceDatabaseWithViews } from '@/application/services/services.type';
import { ViewLayout } from '@/application/types';

export const PERSONAL_CALENDAR_METADATA_KEY = 'hambaft_personal_calendar_v1';
export const PERSONAL_CALENDAR_VIEW_TYPES = ['day', 'week', 'month', 'agenda', 'year'] as const;

export type PersonalCalendarViewType = (typeof PERSONAL_CALENDAR_VIEW_TYPES)[number];

export interface PersonalCalendarSourcePreference {
  databaseId: string;
  viewId: string;
  color: SelectOptionColor;
  visible: boolean;
}

export interface PersonalCalendarPreferences {
  version: 1;
  sources: PersonalCalendarSourcePreference[];
}

export interface PersonalCalendarCandidate {
  databaseId: string;
  viewId: string;
  name: string;
}

export interface PersonalCalendarMetadata {
  version: 1;
  workspaces: Record<string, PersonalCalendarPreferences>;
}

type CalendarTemporalLike = {
  epochMilliseconds?: number;
  hour?: number;
  minute?: number;
  year?: number;
  month?: number;
  day?: number;
  toZonedDateTime?: (
    timeZoneOrOptions: string | { timeZone: string; plainTime: string }
  ) => { epochMilliseconds: number };
};

export function dayFlowDateToDate(value: unknown, timeZone: string, plainTime = '00:00'): Date | undefined {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value;
  if (!value || typeof value !== 'object') return undefined;

  const temporal = value as CalendarTemporalLike;

  if (typeof temporal.epochMilliseconds === 'number') {
    const date = new Date(temporal.epochMilliseconds);

    return Number.isNaN(date.getTime()) ? undefined : date;
  }

  if (temporal.toZonedDateTime) {
    try {
      const zoned = typeof temporal.hour === 'number'
        ? temporal.toZonedDateTime(timeZone)
        : temporal.toZonedDateTime({ timeZone, plainTime });
      const date = new Date(zoned.epochMilliseconds);

      return Number.isNaN(date.getTime()) ? undefined : date;
    } catch {
      return undefined;
    }
  }

  if (typeof temporal.year === 'number' && typeof temporal.month === 'number' && typeof temporal.day === 'number') {
    const [hour, minute] = plainTime.split(':').map(Number);
    const date = new Date(temporal.year, temporal.month - 1, temporal.day, temporal.hour ?? hour, temporal.minute ?? minute);

    return Number.isNaN(date.getTime()) ? undefined : date;
  }

  return undefined;
}

export function createJalaliEventDateRange(
  selectedDate: Date,
  startTime: string,
  endTime: string,
  allDay: boolean,
  timeZone: string
): { start: Date; end?: Date } {
  if (Number.isNaN(selectedDate.getTime())) throw new Error('Calendar event date is invalid');
  const isValidTime = (time: string) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);

  if (!allDay && (!isValidTime(startTime) || !isValidTime(endTime))) {
    throw new Error('Calendar event time is invalid');
  }

  const jalaliDate = Temporal.Instant.fromEpochMilliseconds(selectedDate.getTime())
    .toZonedDateTimeISO(timeZone)
    .toPlainDate()
    .withCalendar('persian');
  const toDate = (time: string) => new Date(Number(
    jalaliDate.toZonedDateTime({ timeZone, plainTime: time }).toInstant().epochMilliseconds
  ));
  const start = toDate(allDay ? '00:00' : startTime);

  if (allDay) return { start };

  const end = toDate(endTime);

  if (end <= start) throw new Error('Calendar event end must be after start');

  return { start, end };
}

const DEFAULT_COLOR = SelectOptionColor.OptionColor9;
const VALID_COLORS = new Set<string>(Object.values(SelectOptionColor));

export function emptyPersonalCalendarPreferences(): PersonalCalendarPreferences {
  return { version: 1, sources: [] };
}

export function readPersonalCalendarPreferences(value: unknown): PersonalCalendarPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return emptyPersonalCalendarPreferences();
  const raw = value as Record<string, unknown>;

  if (raw.version !== 1 || !Array.isArray(raw.sources) || raw.sources.length > 200) {
    return emptyPersonalCalendarPreferences();
  }

  const seen = new Set<string>();
  const sources: PersonalCalendarSourcePreference[] = [];

  for (const candidate of raw.sources) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) continue;
    const source = candidate as Record<string, unknown>;

    if (
      typeof source.databaseId !== 'string' ||
      source.databaseId.length === 0 ||
      source.databaseId.length > 200 ||
      typeof source.viewId !== 'string' ||
      source.viewId.length === 0 ||
      source.viewId.length > 200 ||
      seen.has(source.databaseId)
    ) {
      continue;
    }

    seen.add(source.databaseId);
    sources.push({
      databaseId: source.databaseId,
      viewId: source.viewId,
      color: typeof source.color === 'string' && VALID_COLORS.has(source.color)
        ? source.color as SelectOptionColor
        : DEFAULT_COLOR,
      visible: source.visible !== false,
    });
  }

  return { version: 1, sources };
}

export function readWorkspacePersonalCalendarPreferences(metadata: unknown, workspaceId: string): PersonalCalendarPreferences {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return emptyPersonalCalendarPreferences();
  const stored = (metadata as Record<string, unknown>)[PERSONAL_CALENDAR_METADATA_KEY];

  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return emptyPersonalCalendarPreferences();
  const config = stored as Record<string, unknown>;

  if (config.version !== 1 || !config.workspaces || typeof config.workspaces !== 'object' || Array.isArray(config.workspaces)) {
    return emptyPersonalCalendarPreferences();
  }

  return readPersonalCalendarPreferences((config.workspaces as Record<string, unknown>)[workspaceId]);
}

export function writeWorkspacePersonalCalendarPreferences(
  metadata: unknown,
  workspaceId: string,
  preferences: PersonalCalendarPreferences
): PersonalCalendarMetadata {
  const metadataObject = metadata && typeof metadata === 'object' && !Array.isArray(metadata)
    ? metadata as Record<string, unknown>
    : {};
  const stored = metadataObject[PERSONAL_CALENDAR_METADATA_KEY];
  const current = stored && typeof stored === 'object' && !Array.isArray(stored)
    ? stored as Record<string, unknown>
    : {};
  const workspaces = current.workspaces && typeof current.workspaces === 'object' && !Array.isArray(current.workspaces)
    ? current.workspaces as Record<string, unknown>
    : {};

  return {
    version: 1,
    workspaces: {
      ...workspaces,
      [workspaceId]: readPersonalCalendarPreferences(preferences),
    } as Record<string, PersonalCalendarPreferences>,
  };
}

export function buildPersonalCalendarCandidates(databases: WorkspaceDatabaseWithViews[]): PersonalCalendarCandidate[] {
  return databases.flatMap((database) => {
    if (!database.database_id) return [];
    const calendarViews = database.views
      .filter((view) => !view.is_container && Number(view.layout) === ViewLayout.Calendar && !view.dashboard_owner)
      .sort((a, b) => Number(a.embedded) - Number(b.embedded));
    const view = calendarViews[0];

    if (!view) return [];

    return [{
      databaseId: database.database_id,
      viewId: view.view_id,
      name: getDatabaseContainerView(database)?.name || view.name,
    }];
  });
}

export function selectedPersonalCalendarSources(
  candidates: PersonalCalendarCandidate[],
  preferences: PersonalCalendarPreferences
) {
  const byId = new Map(candidates.map((candidate) => [candidate.databaseId, candidate]));

  return preferences.sources.flatMap((source) => {
    const candidate = byId.get(source.databaseId);

    if (!candidate) return [];

    return [{ ...candidate, ...source, viewId: candidate.viewId }];
  });
}
