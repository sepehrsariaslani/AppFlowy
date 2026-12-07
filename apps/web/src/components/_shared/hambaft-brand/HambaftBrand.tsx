import { Divider } from '@mui/material';
import { useTranslation } from 'react-i18next';

import { ReactComponent as HambaftLogo } from '@/assets/icons/hambaft.svg';

function HambaftBrand({ divider, width }: { divider?: boolean; width?: number }) {
  const { t } = useTranslation();

  return (
    <div
      style={{
        width,
      }}
      className={
        'sticky bottom-[-0.5px] flex w-full transform-gpu flex-col items-center justify-center rounded-[16px] bg-background-primary'
      }
    >
      {divider && <Divider className={'my-0 w-full'} />}

      <a
        href='https://hambaft.ir'
        target='_blank'
        rel='noreferrer'
        aria-label={t('appName')}
        style={{
          width,
        }}
        className={
          'flex  w-full cursor-pointer items-center justify-center gap-2 py-4 text-sm text-text-primary opacity-50'
        }
      >
        <HambaftLogo className={'w-[88px]'} role='img' aria-label={t('appName')} />
      </a>
    </div>
  );
}

export default HambaftBrand;
