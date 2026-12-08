import '@/styles/product.scss';
import HambaftHomeGuide, { HambaftProjectPreview } from '@/components/product/hambaft-home-guide';
import HambaftPersianWorkspace from '@/components/product/hambaft-persian-workspace';
import HambaftStart from '@/components/product/hambaft-start';
import MainDownload from '@/components/product/main-download';
import React from 'react';
import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';
import HambaftPricingNotice from '@/components/product/hambaft-pricing-notice';
import HambaftCapabilities from '@/components/product/hambaft-capabilities';
import HeroUnderlineIcon from '@/components/product/hero-underline-icon';

const title = 'هم‌بافت | Hambaft';
const description = 'فضای کاری یکپارچه برای مدیریت پروژه‌ها، کارها و مستندات تیم.';

export const metadata = hambaftPageMetadata('/', title, description);

export default function Page() {
  return (
    <div lang='fa' dir='rtl' className='product-page hambaft-home' data-testid='hambaft-home'>
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema('/', title, description)} />
      <div className={'af-container'}>
        <div className={'af-box section-1'}>
          <div className={'hero-blob hero-blob-left'} />
          <div className={'hero-blob hero-blob-right'} />
          <div lang='fa' dir='rtl' data-testid='hambaft-home-intro' className='flex w-full flex-col items-center gap-5'>
            <div className={'main-content'}>
              <h1 className='text-style-h1 font-bold'>
                <span className={'hero-highlight'}>
                  هم‌بافت
                  <HeroUnderlineIcon />
                </span>{' '}
                فضای کار تیم شما
              </h1>
              <p className={'text-base text-text-secondary font-normal max-w-[600px]'}>پروژه‌ها، کارها و مستندات تیم را در یک جا مدیریت کنید.</p>
            </div>
            <MainDownload persian />
          </div>
          <HambaftProjectPreview />
        </div>
      </div>
      <HambaftCapabilities />
      <HambaftPersianWorkspace />
      <HambaftPricingNotice />
      <HambaftHomeGuide />
      <HambaftStart />
    </div>
  );
}
