import type { OpenPagesIn } from './open-pages-in';

export type NativeFeedPeek = Extract<OpenPagesIn, 'center_peek' | 'side_peek'>;

export type NativeFeedPropertyLayout = 'compact' | 'stacked';

type NativeFeedPresentation = Readonly<{
  showCover: boolean;
  showContent: boolean;
  showMedia: boolean;
  propertyLayout: NativeFeedPropertyLayout;
  peekMode?: NativeFeedPeek;
  cardWidth?: 'reading' | 'wide';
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
    showMedia: settings !== null && settings.show_media !== false,
    // Only local peek modes use this compatibility path. Full page requires the normal web route.
    peekMode: settings?.open_mode === 'center' ? 'center_peek' : settings?.open_mode === 'side' ? 'side_peek' : undefined,
    propertyLayout: settings?.property_layout === 'stacked' ? 'stacked' : 'compact',
    cardWidth: settings?.card_width === 'wide' || settings?.card_width === 'reading' ? settings.card_width : undefined,
    // Null follows view field visibility; an explicit empty list keeps just the primary field.
    visiblePropertyIds: Array.isArray(selection)
      ? new Set(selection.filter((id): id is string => typeof id === 'string' && id.length > 0))
      : null,
  };
}
