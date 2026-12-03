import { useTranslation } from 'react-i18next';

type Direction = 'ltr' | 'rtl';

/** Radix direction also controls submenu and tab arrow-key behavior. */
export function useControlDirection(explicit?: Direction): Direction {
  const { i18n } = useTranslation();
  if (explicit) return explicit;
  // Some embedded fixtures do not initialize i18next.
  const language = i18n?.language;
  if (language && typeof i18n.dir === 'function') return i18n.dir(language);
  return typeof document !== 'undefined' && document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr';
}
