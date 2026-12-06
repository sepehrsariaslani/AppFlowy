const key = 'appflowy:pending-desktop-download';
const maxAge = 2 * 60 * 1000;
const versionPattern = /^v?\d+\.\d+\.\d+$/;
const desktopPattern = /^(?:macos-universal\.dmg|windows-x86_64\.exe|linux-x86_64\.(?:tar\.gz|deb|rpm|AppImage))$/;

export function isOfficialAppFlowyDesktopRelease(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 512) return false;
  try {
    const url = new URL(value);
    if (url.origin !== 'https://github.com' || url.username || url.password || url.search || url.hash) return false;
    const match = /^\/AppFlowy-IO\/AppFlowy\/releases\/download\/([^/]+)\/Appflowy-([^/]+)$/.exec(url.pathname);
    if (!match) return false;
    const [, version, filename] = match;

    return versionPattern.test(version) && filename.startsWith(version + '-') &&
      desktopPattern.test(filename.slice(version.length + 1));
  } catch {
    return false;
  }
}

export function queueAppFlowyDesktopDownload(url: string) {
  if (!isOfficialAppFlowyDesktopRelease(url)) return false;
  try {
    sessionStorage.setItem(key, JSON.stringify({ url, at: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

export function takeAppFlowyDesktopDownload(): string | null {
  try {
    const saved = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (!saved) return null;
    const value = JSON.parse(saved);
    const age = Date.now() - value?.at;

    return typeof value?.at === 'number' && age >= 0 && age <= maxAge &&
      isOfficialAppFlowyDesktopRelease(value?.url) ? value.url : null;
  } catch {
    return null;
  }
}
