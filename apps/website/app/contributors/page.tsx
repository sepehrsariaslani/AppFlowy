import Link from 'next/link';
import type { Metadata } from 'next';

import { isMarketingPreview } from '@/lib/hambaft-site-metadata';

const upstream = 'https://appflowy.com/contributors';
const title = 'مشارکت‌کنندگان پروژهٔ AppFlowy';
const description = 'از مشارکت‌کنندگان متن‌باز AppFlowy قدردانی می‌کنیم. فهرست رسمی متعلق به همان پروژه است، نه تیم هم‌بافت.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: upstream },
  robots: { index: false, follow: !isMarketingPreview },
  openGraph: { type: 'website', url: upstream, title, description, siteName: 'AppFlowy' },
  twitter: { card: 'summary', title, description },
};

const action = 'inline-flex min-h-11 items-center rounded font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2';

export default function AppFlowyContributorsAttribution() {
  return (
    <div lang='fa' dir='rtl' data-testid='appflowy-legacy-contributors'
      className='mx-auto w-full max-w-[780px] px-4 pb-20 pt-28 sm:px-8 sm:pt-36'
    >
      <h1 className='text-style-h1 font-bold text-text-primary'>مشارکت‌کنندگان <bdi lang='en'>AppFlowy</bdi></h1>
      <p className='mt-4 max-w-[680px] text-base leading-8 text-text-secondary'>
        هم‌بافت بر پایهٔ AppFlowy ساخته می‌شود. از افرادی که در توسعهٔ پروژهٔ متن‌باز، گزارش خطا و نوشتن مستندات آن مشارکت کرده‌اند، قدردانی می‌کنیم.
      </p>
      <p className='mt-3 text-sm leading-7 text-text-secondary'>
        فهرست رسمیِ مشارکت‌کنندگان مربوط به پروژهٔ اصلی است، نه تیم هم‌بافت. برای دیدن نام‌ها از پیوند رسمی استفاده کنید.
      </p>
      <div className='mt-5 flex flex-wrap gap-x-6 text-sm text-text-primary'>
        <a href={upstream} className={action}>دیدن فهرست رسمی AppFlowy</a>
        <Link href='/about' className={action}>دربارهٔ هم‌بافت</Link>
      </div>
    </div>
  );
}
