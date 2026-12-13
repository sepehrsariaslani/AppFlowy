'use client';

import Image from 'next/image';
import { useState } from 'react';

import ProjectTrackerMobileUI from '@/assets/images/download/project-tracker-mobile-ui.webp';

export default function PersianMobileTrackerIllustration() {
  const [unavailable, setUnavailable] = useState(false);

  if (unavailable) {
    return (
      <p data-testid='upstream-mobile-tracker-image-fallback'
        className='rounded-xl border border-border bg-white p-4 text-center text-sm leading-7 text-text-secondary'>
        تصویر نمونه بارگذاری نشد. پیوندهای فروشگاه در همین بخش همچنان در دسترس‌اند.
      </p>
    );
  }

  return (
    <Image
      alt='نمونهٔ تابلوی پیگیری پروژه در نسخهٔ موبایل AppFlowy'
      className='absolute left-0 top-0 h-auto w-full max-w-none'
      sizes='(min-width: 1024px) 315px, 290px'
      src={ProjectTrackerMobileUI}
      onError={() => setUnavailable(true)}
    />
  );
}
