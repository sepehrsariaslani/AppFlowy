import '@/styles/product.scss';
import HambaftStart from '@/components/product/hambaft-start';
import MainDownload from '@/components/product/main-download';
import MainProducts from '@/components/product/main-products';
import SecurityCompliance from '@/components/product/security-compliance';
import { TestimonialSection } from '@/components/product/testimonial-card';
import ReviewsSection from '@/components/product/reviews-section';
import IntegrationsSection from '@/components/product/integrations-section';
import PlatformSection from '@/components/product/platform-section';
import ScrollIcons from '@/components/shared/scroll-icons';
import React from 'react';
import type { Metadata } from 'next';
import HambaftPricingNotice from '@/components/product/hambaft-pricing-notice';
import DevInfoSection from '@/components/product/dev-info-section';
import HambaftCapabilities from '@/components/product/hambaft-capabilities';
import HeroUnderlineIcon from '@/components/product/hero-underline-icon';

const title = 'هم‌بافت | Hambaft';
const description = 'فضای کاری یکپارچه برای مدیریت پروژه‌ها، کارها و مستندات تیم.';

export const metadata: Metadata = {
  title,
  description,
  openGraph: { type: 'website', locale: 'fa_IR', siteName: 'هم‌بافت', title, description },
  twitter: { card: 'summary', title, description },
};

export default function Page() {
  return (
    <div className={'product-page'}>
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
          <div className={'flex w-full flex-col items-center'}>
            <MainProducts />
            <div className={'pointer-events-none w-full absolute inset-x-0 bottom-0 h-[90px] bg-gradient-to-b from-white/0 to-white sm:h-[180px]'} />
          </div>
        </div>
      </div>
      <div className={'w-full bg-white pb-16 pt-24 max-md:py-5 max-md:pt-[60px]'}>
        <ScrollIcons />
      </div>
      <HambaftCapabilities />
      <DevInfoSection />
      <PlatformSection />
      <HambaftPricingNotice />
      <IntegrationsSection />
      <ReviewsSection />
      <TestimonialSection />
      <SecurityCompliance />
      <HambaftStart />
    </div>
  );
}
