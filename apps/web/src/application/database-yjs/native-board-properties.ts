/** Installed card metadata: absent means default, an empty array means title only. */
const NATIVE_CARD_SETTINGS_KEYS = {
  board: 'appflowy_board_view_settings',
  calendar: 'appflowy_calendar_view_settings',
  gallery: 'appflowy_gallery_view_settings',
  timeline: 'appflowy_timeline_view_settings',
} as const;

export function readNativeCardPropertyIds(extra: unknown, layout: keyof typeof NATIVE_CARD_SETTINGS_KEYS): ReadonlySet<string> | null {
  if (typeof extra === 'string') {
    try {
      extra = JSON.parse(extra);
    } catch {
      return null;
    }
  }
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const settings = isRecord(extra) ? extra[NATIVE_CARD_SETTINGS_KEYS[layout]] : null;
  const ids = isRecord(settings) ? settings.visible_property_ids : null;

  if (!Array.isArray(ids)) return null;
  return new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0));
}

export function readNativeBoardPropertyIds(extra: unknown): ReadonlySet<string> | null {
  return readNativeCardPropertyIds(extra, 'board');
}
