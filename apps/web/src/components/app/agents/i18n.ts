import { useTranslation } from 'react-i18next';

export function useAgentTranslation() {
  const { t: translate, i18n } = useTranslation();
  const t = (key: string, options?: { defaultValue?: string }) =>
    String(translate(key, { defaultValue: options?.defaultValue ?? key }));

  return { t, i18n };
}
