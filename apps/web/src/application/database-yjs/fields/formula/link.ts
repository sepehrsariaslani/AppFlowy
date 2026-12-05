/** Absolute web URLs only. Invalid input remains display text. */
export function formulaLinkHref(input: string): string | undefined {
  if (!input || input.length > 2048 || input.includes('\\')) return;
  for (let index = 0; index < input.length; index += 1) {
    const code = input.charCodeAt(index);

    if (code <= 32 || (code >= 127 && code <= 159)) return;
  }
  if (!/^https?:\/\/[^/?#]/i.test(input)) return;

  try {
    const url = new URL(input);

    if (!url.hostname || url.username || url.password || url.origin === 'null') return;

    return url.href.length <= 2048 ? url.href : undefined;
  } catch {
    return;
  }
}
