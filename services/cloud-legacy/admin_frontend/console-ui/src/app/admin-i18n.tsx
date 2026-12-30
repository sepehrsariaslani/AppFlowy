import type { ReactNode } from 'react';

import { InternationalizationProvider } from '@astryxdesign/core/i18n';

const persianFieldMessages = {
  'fa-IR': {
    '@astryx.field.required': 'الزامی',
    '@astryx.field.optional': 'اختیاری',
  },
};

export function AdminI18n({ children, requiredText }: { children: ReactNode; requiredText: string }) {
  const isEnglish = document.documentElement.lang === 'en';
  const direction = document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr';

  return (
    <InternationalizationProvider
      dir={direction}
      locale={isEnglish ? 'en-US' : 'fa-IR'}
      overrides={{ 'fa-IR': { ...persianFieldMessages['fa-IR'], '@astryx.field.required': requiredText } }}
    >
      {children}
    </InternationalizationProvider>
  );
}
