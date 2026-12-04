export type NativeFeedPropertyLayout = 'compact' | 'stacked';

type NativeFeedPresentation = Readonly<{
  showCover: boolean;
  showContent: boolean;
  propertyLayout: NativeFeedPropertyLayout;
  visiblePropertyIds: ReadonlySet<string> | null;
}>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The installed client hides each preview only for an explicit boolean false. */
export function readNativeFeedPresentation(extra: unknown): NativeFeedPresentation {
  if (typeof extra === 'string') {
    try {
      extra = JSON.parse(extra);
    } catch {
      extra = null;
    }
  }

  const raw = isRecord(extra) ? extra.appflowy_feed_view_settings : null;
  const settings = isRecord(raw) ? raw : null;
  const selection = settings?.visible_property_ids;

  return {
    showCover: settings?.show_cover !== false,
    showContent: settings?.show_content !== false,
    propertyLayout: settings?.property_layout === 'stacked' ? 'stacked' : 'compact',
    // Null follows view field visibility; an explicit empty list keeps just the primary field.
    visiblePropertyIds: Array.isArray(selection)
      ? new Set(selection.filter((id): id is string => typeof id === 'string' && id.length > 0))
      : null,
  };
}
