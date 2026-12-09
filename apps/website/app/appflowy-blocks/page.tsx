import Link from 'next/link';
import type { Metadata } from 'next';

import { isMarketingPreview } from '@/lib/hambaft-site-metadata';

const upstream = 'https://appflowy.com/appflowy-blocks';
const title = 'اجزای توسعهٔ AppFlowy';
const description = 'ویرایشگر متن و برد کانبان Flutter متعلق به پروژهٔ اصلی AppFlowy هستند؛ این‌ها قالب یا محصول هم‌بافت نیستند.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: upstream },
  robots: { index: false, follow: !isMarketingPreview },
  openGraph: { type: 'website', url: upstream, title, description, siteName: 'AppFlowy' },
  twitter: { card: 'summary', title, description },
};

const packages = [
  {
    name: 'AppFlowy Editor',
    description: 'ویرایشگر متن غنی برای توسعه‌دهندگان فلاتر.',
    href: 'https://pub.dev/packages/appflowy_editor',
  },
  {
    name: 'AppFlowy Board',
    description: 'برد کانبان فلاتر برای جابه‌جایی کارت‌ها با کشیدن و رها کردن.',
    href: 'https://pub.dev/packages/appflowy_board',
  },
] as const;

const action = 'inline-flex min-h-11 items-center rounded font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2';

export default function AppFlowyBlocksAttributionPage() {
  return (
    <section lang='fa' dir='rtl' aria-labelledby='upstream-blocks-title' data-testid='appflowy-legacy-blocks'
      className='mx-auto w-full max-w-[880px] px-4 pb-20 pt-28 sm:px-8 sm:pt-36'
    >
      <h1 id='upstream-blocks-title' className='text-style-h1 font-bold text-text-primary'>اجزای توسعهٔ <bdi lang='en'>AppFlowy</bdi></h1>
      <p className='mt-4 max-w-[720px] text-base leading-8 text-text-secondary'>
        این دو بسته متعلق به پروژهٔ اصلی <bdi lang='en'>AppFlowy</bdi> هستند و برای ساخت نرم‌افزار با فلاتر استفاده می‌شوند؛ قالب یا محصول هم‌بافت نیستند.
      </p>
      <ul className='mt-6 grid min-w-0 gap-4 sm:grid-cols-2'>
        {packages.map(({ name, description, href }) => (
          <li key={name} className='min-w-0 rounded-xl border border-border bg-white p-5'>
            <h2 className='font-bold text-text-primary'><bdi lang='en'>{name}</bdi></h2>
            <p className='mt-2 text-sm leading-7 text-text-secondary'>{description}</p>
            <a href={href} className={action}>
              مستندات <bdi className='ms-1' lang='en'>{name}</bdi>
            </a>
          </li>
        ))}
      </ul>
      <div className='mt-5 flex flex-wrap gap-x-6 text-sm text-text-primary'>
        <a href={upstream} className={action}>صفحهٔ رسمی AppFlowy</a>
        <Link href='/starter-kits' className={action}>دیدن قالب‌های فارسی هم‌بافت</Link>
      </div>
    </section>
  );
}
