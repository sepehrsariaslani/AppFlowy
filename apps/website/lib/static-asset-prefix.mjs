/** The canonical/marketing site URL is not a static asset CDN. */
export function resolveStaticAssetPrefix(production, rawPrefix) {
  if (!production || !rawPrefix?.trim()) return undefined;

  try {
    const url = new URL(rawPrefix.trim());

    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
      return undefined;
    }

    return url.origin + url.pathname.replace(/\/+$/, '');
  } catch {
    return undefined;
  }
}
