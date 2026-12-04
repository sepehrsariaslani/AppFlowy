export type AppTextDirection = 'ltr' | 'rtl';

const RTL_LANGUAGES = new Set(['ar', 'ckb', 'dv', 'fa', 'he', 'ks', 'ku', 'nqo', 'ps', 'sd', 'syr', 'ug', 'ur', 'yi']);

export function getTextDirection(language = 'fa'): AppTextDirection {
  const baseLanguage = language?.trim().replaceAll('_', '-').split('-')[0]?.toLowerCase();

  return baseLanguage && RTL_LANGUAGES.has(baseLanguage) ? 'rtl' : 'ltr';
}

export function syncDocumentLocale(language?: string): void {
  if (typeof document === 'undefined') return;

  const normalizedLanguage = language?.trim().replaceAll('_', '-') || 'fa';

  document.documentElement.lang = normalizedLanguage;
  document.documentElement.dir = getTextDirection(normalizedLanguage);
}
