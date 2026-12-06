import Link from 'next/link';
import type { Metadata } from 'next';

import { isMarketingPreview } from '@/lib/hambaft-site-metadata';

const upstreamNewsletter = 'https://appflowy.com/subscribe-newsletter';
const title = 'خبرهای هم‌بافت و خبرنامهٔ AppFlowy';
const description = 'تازه‌های هم‌بافت را بدون ثبت ایمیل بخوانید. خبرنامهٔ AppFlowy به پروژهٔ اصلی تعلق دارد.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: upstreamNewsletter },
  robots: { index: false, follow: !isMarketingPreview },
  openGraph: {
    type: 'website',
    url: upstreamNewsletter,
    title,
    description,
    siteName: 'AppFlowy',
  },
  twitter: { card: 'summary', title, description },
};

export default function LegacyNewsletterPage() {
  return (
    <div lang='fa' dir='rtl' data-testid='hambaft-legacy-newsletter'
      className='mx-auto w-full max-w-[780px] px-4 pb-20 pt-28 sm:px-8 sm:pt-36'
    >
      <header>
        <h1 className='text-style-h1 font-bold text-text-primary'>تازه‌های هم‌بافت و خبرنامهٔ AppFlowy</h1>
        <p className='mt-4 text-base leading-8 text-text-secondary'>
          این نشانی قدیمی برای خبرنامهٔ AppFlowy است، نه هم‌بافت.
        </p>
      </header>
      <section aria-labelledby='hambaft-news-title'
        className='mt-7 rounded-xl border border-border bg-white p-5 sm:p-6'
      >
        <h2 id='hambaft-news-title' className='text-lg font-bold text-text-primary'>خبرهای هم‌بافت</h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          تغییرهای نسخهٔ وب، برنامهٔ نصبی و سایت هم‌بافت را بدون ثبت ایمیل بخوانید.
        </p>
        <Link href='/updates' className='mt-3 inline-flex min-h-11 items-center font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
          خواندن تازه‌های هم‌بافت
        </Link>
      </section>
      <section aria-labelledby='upstream-newsletter-title'
        className='mt-4 rounded-xl border border-border bg-gray-50 p-5 sm:p-6'
      >
        <h2 id='upstream-newsletter-title' className='text-lg font-bold text-text-primary'>خبرنامهٔ پروژهٔ اصلی AppFlowy</h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          اگر خبرنامهٔ AppFlowy را می‌خواهید، ثبت ایمیل اختیاری است و در سایت خود AppFlowy انجام می‌شود. این صفحه ایمیل نمی‌گیرد.
        </p>
        <a href={upstreamNewsletter}
          className='mt-3 inline-flex min-h-11 items-center font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
        >
          رفتن به خبرنامه در سایت AppFlowy
        </a>
      </section>
    </div>
  );
}
