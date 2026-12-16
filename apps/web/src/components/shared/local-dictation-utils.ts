export const MAX_LOCAL_ASR_AUDIO_BYTES = 25 * 1024 * 1024;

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
