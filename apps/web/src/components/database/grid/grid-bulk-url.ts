/** Match the installed editor's absolute HTTP(S) URL contract without looking up the URL. */
export function parseGridBulkUrl(input: string): string | null {
  const value = input.trim();

  // Reject characters the browser might remove or reinterpret while parsing.
  if (!value || /[\s\\]/u.test(value) || Array.from(value).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return null;

  const authority = /^https?:\/\/([^/?#]+)/i.exec(value)?.[1];

  if (!authority || authority.includes('@')) return null;

  try {
    const url = new URL(value);

    return (url.protocol === 'http:' || url.protocol === 'https:') &&
      url.hostname && !url.username && !url.password ? value : null;
  } catch {
    return null;
  }
}
