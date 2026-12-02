export type ListPageOpenMode = 'center' | 'side' | 'fullPage';

/**
 * Match the explicit Gallery/List metadata contract used by Flutter.
 * Absence of both settings keeps the native web default; explicit unknown
 * string values use Flutter's conservative center fallback.
 */
export function resolveListOpenMode(gallery: Record<string, unknown> | undefined): ListPageOpenMode | undefined {
  const mode = gallery?.open_mode;
  if (mode === 'center' || mode === 'side' || mode === 'fullPage') return mode;
  if (typeof mode === 'string') return 'center';
  if (typeof gallery?.side_peek === 'boolean') return gallery.side_peek ? 'side' : 'center';
  return undefined;
}
