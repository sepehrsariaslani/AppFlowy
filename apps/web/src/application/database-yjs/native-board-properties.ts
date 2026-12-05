/** Installed card metadata: absent means default, an empty array means title only. */
export function readNativeCardPropertyIds(extra: unknown, layout: 'board' | 'calendar'): ReadonlySet<string> | null {
  if (typeof extra === 'string') {
    try {
      extra = JSON.parse(extra);
    } catch {
      return null;
    }
  }
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const key = layout === 'board' ? 'appflowy_board_view_settings' : 'appflowy_calendar_view_settings';
  const settings = isRecord(extra) ? extra[key] : null;
  const ids = isRecord(settings) ? settings.visible_property_ids : null;

  if (!Array.isArray(ids)) return null;
  return new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0));
}

export function readNativeBoardPropertyIds(extra: unknown): ReadonlySet<string> | null {
  return readNativeCardPropertyIds(extra, 'board');
}
