import * as Y from 'yjs';

import type { YDatabaseFieldSettings, YDatabaseView } from '@/application/types';
import { YjsDatabaseKey as K } from '@/application/types';

export const RELATED_SUBTABLE_VIEW_SETTINGS_KEY = 'hambaftRelatedSubtableViewSettingsV1';

export type RelatedSubtableSort = { id: string; direction: 'ascending' | 'descending' };
export type RelatedSubtableRange = { id: string; minimum: number | null; maximum: number | null; emptyOnly: boolean };
export type RelatedSubtableCheckbox = { id: string; state: 'checked' | 'unchecked' | 'unknown' };
export type RelatedSubtableDate = {
  id: string;
  presence: 'recorded' | 'missing' | 'invalid' | 'between';
  from?: string;
  to?: string;
  start?: number | null;
  end?: number | null;
  persian?: boolean;
};
export type RelatedSubtableSelect = { id: string; optionId: string };

export interface RelatedSubtableViewSettings {
  columns?: string[];
  sort?: RelatedSubtableSort;
  showTotals?: true;
  range?: RelatedSubtableRange;
  checkbox?: RelatedSubtableCheckbox;
  date?: RelatedSubtableDate;
  select?: RelatedSubtableSelect;
}

const EMPTY_SETTINGS: RelatedSubtableViewSettings = {};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readId(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 && value.length <= 256 ? value : undefined;
}

function readFinite(value: unknown): number | null | undefined {
  return value === null ? null : typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** Treat malformed or old extension data as an empty view, never as a filter. */
export function parseRelatedSubtableViewSettings(value: unknown): RelatedSubtableViewSettings {
  if (typeof value !== 'string' || value.length > 8192) return EMPTY_SETTINGS;

  let raw: unknown;

  try {
    raw = JSON.parse(value);
  } catch {
    return EMPTY_SETTINGS;
  }

  if (!isRecord(raw) || raw.version !== 1) return EMPTY_SETTINGS;

  const settings: RelatedSubtableViewSettings = {};

  if (Array.isArray(raw.columns) && raw.columns.length > 0 && raw.columns.length <= 20 &&
      raw.columns.every((id) => readId(id)) && new Set(raw.columns).size === raw.columns.length) {
    settings.columns = raw.columns as string[];
  }

  if (isRecord(raw.sort)) {
    const id = readId(raw.sort.id);
    const direction = raw.sort.direction;

    if (id && (direction === 'ascending' || direction === 'descending')) settings.sort = { id, direction };
  }

  if (raw.showTotals === true) settings.showTotals = true;
  if (isRecord(raw.range)) {
    const id = readId(raw.range.id);
    const minimum = readFinite(raw.range.minimum);
    const maximum = readFinite(raw.range.maximum);

    if (
      id &&
      typeof raw.range.emptyOnly === 'boolean' &&
      minimum !== undefined &&
      maximum !== undefined &&
      (raw.range.emptyOnly || minimum !== null || maximum !== null) &&
      (minimum === null || maximum === null || minimum <= maximum)
    ) {
      settings.range = { id, minimum, maximum, emptyOnly: raw.range.emptyOnly };
    }
  }

  if (isRecord(raw.checkbox)) {
    const id = readId(raw.checkbox.id);
    const state = raw.checkbox.state;

    if (id && (state === 'checked' || state === 'unchecked' || state === 'unknown')) settings.checkbox = { id, state };
  }

  if (isRecord(raw.date)) {
    const id = readId(raw.date.id);
    const presence = raw.date.presence;

    if (id && (presence === 'recorded' || presence === 'missing' || presence === 'invalid')) {
      settings.date = { id, presence };
    } else if (id && presence === 'between') {
      const start = readFinite(raw.date.start);
      const end = readFinite(raw.date.end);
      const from = typeof raw.date.from === 'string' && raw.date.from.length <= 10 ? raw.date.from : undefined;
      const to = typeof raw.date.to === 'string' && raw.date.to.length <= 10 ? raw.date.to : undefined;

      if (
        start !== undefined &&
        end !== undefined &&
        (start !== null || end !== null) &&
        (start === null || end === null || start <= end) &&
        (from || to)
      ) {
        settings.date = {
          id,
          presence,
          from,
          to,
          start,
          end,
          persian: raw.date.persian === true,
        };
      }
    }
  }

  if (isRecord(raw.select)) {
    const id = readId(raw.select.id);
    const optionId = readId(raw.select.optionId);

    if (id && optionId) settings.select = { id, optionId };
  }

  return settings;
}

export function serializeRelatedSubtableViewSettings(settings: RelatedSubtableViewSettings): string {
  const parsed = parseRelatedSubtableViewSettings(JSON.stringify({ version: 1, ...settings }));

  return JSON.stringify({ version: 1, ...parsed });
}

export function readRelatedSubtableViewSettings(
  view: YDatabaseView | undefined,
  fieldId: string
): RelatedSubtableViewSettings {
  const setting = view?.get(K.field_settings)?.get(fieldId) as Y.Map<unknown> | undefined;

  return parseRelatedSubtableViewSettings(setting?.get(RELATED_SUBTABLE_VIEW_SETTINGS_KEY));
}

export function writeRelatedSubtableViewSettings(
  view: YDatabaseView,
  fieldId: string,
  settings: RelatedSubtableViewSettings
) {
  let fieldSettings = view.get(K.field_settings);

  if (!fieldSettings) {
    fieldSettings = new Y.Map() as YDatabaseFieldSettings;
    view.set(K.field_settings, fieldSettings);
  }

  let setting = fieldSettings.get(fieldId) as Y.Map<unknown> | undefined;

  if (!setting) {
    setting = new Y.Map();
    fieldSettings.set(fieldId, setting);
  }

  const serialized = serializeRelatedSubtableViewSettings(settings);

  if (serialized === '{"version":1}') setting.delete(RELATED_SUBTABLE_VIEW_SETTINGS_KEY);
  else setting.set(RELATED_SUBTABLE_VIEW_SETTINGS_KEY, serialized);
}
