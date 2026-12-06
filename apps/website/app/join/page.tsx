import type { Metadata } from 'next';

import { joinPageConfig } from '@/lib/config/pages';
import { isMarketingPreview } from '@/lib/hambaft-site-metadata';

const official = 'https://appflowy.com/join';
const title = 'فرصت‌های شغلی پروژهٔ اصلی AppFlowy';
const description = 'نشانی رسمی و پیوندهای ثبت‌شدهٔ فرصت‌های شغلی AppFlowy؛ این صفحه اطلاعیهٔ استخدام هم‌بافت نیست.';
const linkStyle = 'inline-flex min-h-11 items-center rounded font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: official },
  robots: { index: false, follow: !isMarketingPreview },
  openGraph: { type: 'website', url: official, title, description, siteName: 'AppFlowy' },
  twitter: { card: 'summary', title, description },
};

export default function UpstreamCareersPage() {
  return (
    <main lang='fa' dir='rtl' data-testid='appflowy-legacy-careers'
      className='mx-auto w-full max-w-[880px] px-4 pb-20 pt-28 sm:px-8 sm:pt-36'>
      <h1 className='text-style-h1 font-bold text-text-primary'>فرصت‌های شغلی پروژهٔ اصلی <bdi lang='en'>AppFlowy</bdi></h1>
      <p className='mt-4 max-w-[640px] text-base leading-8 text-text-secondary'>
        این صفحه آگهی استخدام هم‌بافت نیست. پیوندهای زیر به پروژهٔ اصلی <bdi lang='en'>AppFlowy</bdi> مربوط‌اند و وضعیت فعلی هر فرصت در سایت رسمی آن مشخص می‌شود.
      </p>
      <section id='opening' aria-labelledby='appflowy-careers-opening' className='mt-6 scroll-mt-28 rounded-xl border border-border p-5'>
        <h2 id='appflowy-careers-opening' className='text-style-h4 font-bold text-text-primary'>آگهی‌های پروژهٔ اصلی</h2>
        {joinPageConfig.jobs.length > 0 ? (
          <ul className='mt-3'>
            {joinPageConfig.jobs.map(({ title: jobTitle, link }) => (
              <li key={link}><a href={link} className={linkStyle}>
                <bdi lang='en'>{jobTitle}</bdi><span className='sr-only'> در AppFlowy</span>
              </a></li>
            ))}
          </ul>
        ) : (
          <p className='mt-3 text-sm leading-7 text-text-secondary'>در این نسخه آگهی‌ای فهرست نشده است. صفحهٔ رسمی را ببینید.</p>
        )}
        <a href={official} className={linkStyle}>صفحهٔ رسمی فرصت‌های شغلی AppFlowy</a>
      </section>
      <a href='/about' className={`mt-4 ${linkStyle}`}>دربارهٔ هم‌بافت</a>
    </main>
  );
}
