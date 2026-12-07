'use client';

import { useClient } from '@/lib/hooks/use-client';
import { getDownloadSteps, getOsFromName, type DesktopOS } from '@/components/download/download-steps';
import React, { useEffect, useMemo, useState } from 'react';
import { download } from '@/lib/download';
import Image, { type StaticImageData } from 'next/image';
import { takeAppFlowyDesktopDownload } from '@/lib/legacy-download-handoff';
import MobileAppBanner from '@/components/shared/mobile-app-banner';

function GuideIllustration({ image }: { image: StaticImageData }) {
  const [unavailable, setUnavailable] = useState(false);

  if (unavailable) {
    return (
      <p data-testid='upstream-download-image-fallback'
        className='mb-6 flex items-center justify-center rounded-[16px] border border-border bg-gray-50 p-4 text-center text-sm text-text-secondary'
        style={{ aspectRatio: image.width / image.height }}>
        تصویر این مرحله بارگذاری نشد؛ راهنمای متنی در ادامه است.
      </p>
    );
  }
  return (
    <Image src={image} alt='' className='mb-6 h-auto w-full rounded-[16px]'
      sizes='(min-width: 768px) 33vw, 100vw' priority onError={() => setUnavailable(true)} />
  );
}

function Downloading() {
  const { isClient, os } = useClient();
  const [guide, setGuide] = useState<DesktopOS | null>(null);
  const guideOs = guide ?? getOsFromName(os?.name);
  const steps = useMemo(() => getDownloadSteps(guideOs), [guideOs]);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const address = takeAppFlowyDesktopDownload();

    if (!address) return;
    setSelected(address);
  }, []);

  return (
    <>
      <section className={'flex w-full justify-center px-8 pt-8 max-sm:px-4'}>
        <div className={'flex w-full max-w-[1280px] flex-col items-center'}>
          <div lang='fa' dir='rtl' data-testid='upstream-download-action' className='text-center'>
            <h1 className='text-style-h1 font-bold text-text-primary'>دریافت نسخهٔ اصلی AppFlowy</h1>
            <p className='mt-4 text-base leading-8 text-text-secondary'>
              {selected ? 'بستهٔ انتخاب‌شده متعلق به AppFlowy است. برای شروع دریافت، دکمهٔ زیر را بزنید.' :
                'دریافت خودکار شروع نمی‌شود. برای انتخاب بسته، به صفحهٔ رسمی AppFlowy بروید.'}
            </p>
            {selected ? (
              <button type='button' onClick={() => download(selected, false)}
                data-testid='upstream-download-start'
                className='mt-4 min-h-11 rounded-lg border border-border px-4 py-2 font-medium focus-visible:outline focus-visible:outline-2'
              >
                دریافت بستهٔ انتخاب‌شدهٔ AppFlowy
              </button>
            ) : (
              <a href='https://appflowy.com/download'
                className='mt-4 inline-flex min-h-11 items-center rounded-lg border border-border px-4 py-2 font-medium focus-visible:outline focus-visible:outline-2'
              >
                انتخاب بسته در سایت AppFlowy
              </a>
            )}
          </div>

          <label lang='fa' dir='rtl' className='mt-10 flex min-w-0 flex-wrap items-center justify-center gap-2 text-sm font-medium'>
            سیستم‌عامل راهنمای نصب
            <select dir='ltr' lang='en' value={guideOs} disabled={!isClient}
              className='min-h-11 rounded-lg border border-border bg-white px-3 focus-visible:outline focus-visible:outline-2'
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (value === 'macos' || value === 'windows' || value === 'linux') setGuide(value);
              }}>
              <option value='macos'>macOS</option>
              <option value='windows'>Windows</option>
              <option value='linux'>Linux</option>
            </select>
          </label>
          <ol lang='fa' dir='rtl' data-testid='upstream-download-guide'
            className='mt-8 grid w-full grid-cols-1 gap-5 text-start max-sm:gap-10 md:grid-cols-3'>
            {steps.map((step) => (
              <li key={step.title} className={'flex flex-col'}>
                {step.image && <GuideIllustration key={step.image.src} image={step.image} />}
                <h2 className={'text-[18px] font-semibold leading-[1.4] tracking-[-0.02em] text-text-primary'}>
                  {step.title}
                </h2>
                <p className={'mt-1 text-[15px] leading-[1.5] text-text-secondary'}>{step.description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <MobileAppBanner persianUpstream className={'bg-transparent pt-[200px] pb-[160px] max-sm:py-[80px]'} />
    </>
  );
}

export default Downloading;
