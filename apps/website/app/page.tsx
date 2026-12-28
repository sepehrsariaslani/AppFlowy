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
import HambaftUseCaseShowcase from '@/components/product/hambaft-use-case-showcase';
import Link from 'next/link';
import Image from 'next/image';

const title = 'هم‌بافت | فضای کار تیمی و مدیریت پروژه | Hambaft';
const description = 'هم‌بافت فضای کار فارسی برای مدیریت پروژه، کارها و مستندات تیم شماست. ایده‌ها و دانش تیم را در یک جا کنار هم بیاورید.';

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
            <Link
              href='/product/all-features'
              data-testid='hambaft-home-feature-announcement'
              className='min-h-10 inline-flex items-center gap-2 rounded-full border border-border bg-gray-50 px-4 py-2 text-sm text-text-secondary transition-colors hover:bg-white hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'
            >
              <span className='rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-white'>تازه</span>
              فهرست فارسی قابلیت‌های هم‌بافت
              <span aria-hidden='true'>←</span>
            </Link>
            <div className={'main-content'}>
              <h1 className='text-style-h1 font-bold text-text-primary'>
                یک مغز مشترک برای<br /> تیم و دستیارهای هوشمند شما
              </h1>
              <p className='text-base font-semibold leading-8 text-primary'>
                کنار هم می‌بافیم، محکم‌تر پیش می‌رویم.
              </p>
              <p className={'max-w-[720px] text-base font-normal leading-8 text-text-secondary'}>
                ایده‌ها، کارها و دانش تیم‌تان را در یک فضای کاری فارسی به هم پیوند دهید.
              </p>
            </div>
            <MainDownload persian />
          </div>
          <HambaftProjectPreview />
        </div>
      </div>
      <section lang='fa' dir='rtl' aria-labelledby='hambaft-weave-title'
        className='mx-auto grid w-full max-w-[1120px] items-center gap-8 px-4 py-12 sm:px-7 md:grid-cols-2 md:py-16'>
        <div>
          <h2 id='hambaft-weave-title' className='text-style-h2 font-bold text-text-primary'>ایده‌ها را به هم ببافیم</h2>
          <p className='mt-4 text-base leading-8 text-text-secondary'>
            هر رشته از کار، بخشی از یک بافت بزرگ‌تر است. در هم‌بافت، کارها و دانسته‌های تیم کنار هم می‌مانند.
          </p>
        </div>
        <Image src='/images/hambaft-woven-brand.png' alt='نشان هم‌بافت با دو رشتهٔ بافته‌شدهٔ آبی و سرمه‌ای'
          width={1536} height={1024} sizes='(max-width: 767px) 100vw, 560px'
          className='h-auto w-full rounded-3xl' />
      </section>
      <HambaftCapabilities />
      <HambaftUseCaseShowcase />
      <HambaftPersianWorkspace />
      <HambaftPricingNotice />
      <HambaftHomeGuide />
      <HambaftStart />
    </div>
  );
}
