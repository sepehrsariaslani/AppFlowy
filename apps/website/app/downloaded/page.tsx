import type { Metadata } from 'next';
import Link from 'next/link';

import Downloading from '@/components/shared/downloading';
import '@/styles/downloading.scss';

const upstreamDownload = 'https://appflowy.com/download';

export const metadata: Metadata = {
  title: 'راهنمای دریافت نسخهٔ اصلی AppFlowy',
  description: 'راهنمای فارسی نصب AppFlowy و پیوند جداگانهٔ وضعیت نسخه‌های هم‌بافت.',
  alternates: { canonical: upstreamDownload },
  robots: { index: false, follow: true },
};

export default function DownloadedPage() {
  return (
    <div className='download-progress-page'>
      <div className='page-blob page-blob-left' />
      <div className='page-blob page-blob-right' />
      <aside
        lang='fa'
        dir='rtl'
        className='z-10 mx-4 mt-24 max-w-[800px] rounded-xl border border-border bg-gray-50 p-4 text-start sm:mx-8'
        data-testid='hambaft-legacy-download-notice'
      >
        <p className='text-sm leading-7 text-text-secondary'>
          این مسیر برای فایل‌های نصب AppFlowy است. از اینجا فایل نصب هم‌بافت دریافت نمی‌شود.
        </p>
        <Link
          href='/download'
          className='min-h-9 mt-2 inline-flex items-center rounded text-sm font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
        >
          دیدن وضعیت نسخه‌های هم‌بافت
        </Link>
      </aside>
      <Downloading />
    </div>
  );
}
