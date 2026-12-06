/**
 * A search key, not a rewrite of stored or displayed values. Preserve word
 * boundaries and accents; only fold Persian/Arabic keyboard variants.
 */
export function normalizeDatabaseSearchText(value: string): string {
  const lowered = value.toLocaleLowerCase();

  if (!/[\u0600-\u06ff\u200c\u200d]/u.test(lowered)) return lowered;

  return lowered
    .replace(/[يى]/gu, 'ی')
    .replace(/ك/gu, 'ک')
    .replace(/[٠-٩۰-۹]/gu, (digit) => String(digit.charCodeAt(0) & 0x0f))
    .replace(/(\p{Script=Arabic})[ \u200c\u200d]+(?=\p{Script=Arabic})/gu, '$1 ');
}
