/** Installed Board metadata: absent means default, an empty array means title only. */
export function readNativeBoardPropertyIds(extra: unknown): ReadonlySet<string> | null {
  if (typeof extra === 'string') {
    try {
      extra = JSON.parse(extra);
    } catch {
      return null;
    }
  }
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const settings = isRecord(extra) ? extra.appflowy_board_view_settings : null;
  const ids = isRecord(settings) ? settings.visible_property_ids : null;

  if (!Array.isArray(ids)) return null;
  return new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0));
}
