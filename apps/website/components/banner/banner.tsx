'use client';

import React, { useEffect } from 'react';
import { useBanner } from '@/components/banner/banner.hooks';
import NextTopLoader from 'nextjs-toploader';
import { usePathname, useRouter } from 'next/navigation';

function Banner() {
  const { show, onClickLearnMore, version } = useBanner();
  const pathname = usePathname();
  const router = useRouter();
  const isPricingPage = pathname === '/pricing';
  const visible = Boolean(show && version && !isPricingPage);

  const progress = ['downloading', 'downloaded'].some((path) => pathname.includes(path)) ? null : (
    <NextTopLoader showSpinner={false} color={'#8427E0'} />
  );

  useEffect(() => {
    const preloadedPages = ['/', '/download', '/what-is-new'];

    if (preloadedPages.includes(pathname)) {
      preloadedPages.forEach((page) => {
        if (page !== pathname) {
          router.prefetch(page);
        }
      });
    }
  }, [pathname, router]);

  return (
    <div className={'transform translate-z-0'}>
      <div
        className='banner'
        lang='fa'
        dir='rtl'
        aria-hidden={!visible}
        data-testid='hambaft-upstream-release-banner'
        style={{
          height: visible ? 36 : 0,
          opacity: visible ? 1 : 0,
          display: isPricingPage ? 'none' : undefined,
        }}
      >
        <span className='text-xs sm:text-sm'>
          تازه‌های <bdi dir='ltr' lang='en'>AppFlowy</bdi>
          {version && <>{' '}<bdi dir='ltr' lang='en'>{version}</bdi></>}
        </span>
        <button type='button' onClick={onClickLearnMore} disabled={!visible}
          className='learn-more-link ms-2 rounded text-xs focus-visible:outline focus-visible:outline-2 sm:text-sm'>
          جزئیات نسخهٔ AppFlowy
        </button>
      </div>
      {progress}
    </div>
  );
}

export default Banner;
