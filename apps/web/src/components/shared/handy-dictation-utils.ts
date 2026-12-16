export const DEFAULT_HANDY_API_ORIGIN = 'http://127.0.0.1:8765';
export const MAX_HANDY_AUDIO_BYTES = 25 * 1024 * 1024;

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

export function normalizeHandyApiOrigin(value: string): string {
  let url: URL;

  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('invalid-address');
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    url.protocol !== 'http:' ||
    !LOOPBACK_HOSTS.has(hostname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !['', '/'].includes(url.pathname)
  ) {
    throw new Error('invalid-address');
  }

  return url.origin;
}

export function transcriptInsertion(value: string, start: number, end: number, transcript: string) {
  const safeStart = Math.max(0, Math.min(start, value.length));
  const safeEnd = Math.max(safeStart, Math.min(end, value.length));
  const before = value.slice(0, safeStart);
  const after = value.slice(safeEnd);
  const spokenText = transcript.trim();
  const prefix = before && !/\s$/.test(before) ? ' ' : '';
  const suffix = after && !/^\s/.test(after) ? ' ' : '';
  const inserted = `${prefix}${spokenText}${suffix}`;

  return {
    text: `${before}${inserted}${after}`,
    caret: before.length + inserted.length,
  };
}

export function audioFileExtension(mimeType: string): string {
  if (mimeType.startsWith('audio/mp4')) return 'mp4';
  if (mimeType.startsWith('audio/ogg')) return 'ogg';
  if (mimeType.startsWith('audio/webm')) return 'webm';
  return 'webm';
}
