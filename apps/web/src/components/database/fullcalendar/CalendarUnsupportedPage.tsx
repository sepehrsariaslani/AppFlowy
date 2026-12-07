import { useTranslation } from 'react-i18next';

import { ReactComponent as CalendarLogo } from '@/assets/icons/warning_logo.svg';
import { Button } from '@/components/ui/button';

export function CalendarUnsupportedPage() {
  const { t } = useTranslation();

  return (
    <div className='flex flex-col items-center justify-center px-4 py-16 max-sm:py-6'>
      {/* Icon */}
      <div className='mb-6'>
        <CalendarLogo className='h-12 w-12 text-text-placeholder' />
      </div>

      {/* Title */}
      <h2 className='mb-4 text-center text-lg font-semibold text-text-title'>{t('calendarUnsupported.title')}</h2>

      {/* Description */}
      <p className='mb-8 max-w-md text-center text-text-caption'>{t('calendarUnsupported.description')}</p>

      {/* Buttons */}
      <div className='flex flex-col gap-3 max-sm:w-full sm:flex-row'>
        <Button onClick={() => window.open('https://hambaft.ir/download', '_blank')}>
          {t('calendarUnsupported.download')}
        </Button>
        <Button variant='outline' onClick={() => window.open('/app', '_self')}>
          {t('landingPage.backToHome')}
        </Button>
      </div>
    </div>
  );
}
