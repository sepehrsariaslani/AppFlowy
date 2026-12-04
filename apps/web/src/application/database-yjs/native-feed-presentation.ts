type NativeFeedPresentation = Readonly<{ showCover: boolean; showContent: boolean }>;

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

  return {
    showCover: settings?.show_cover !== false,
    showContent: settings?.show_content !== false,
  };
}
