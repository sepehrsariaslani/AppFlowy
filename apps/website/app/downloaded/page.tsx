import { Metadata } from 'next';
import React from 'react';
import Link from 'next/link';
import Downloading from '@/components/shared/downloading';
import '@/styles/downloading.scss';

const upstreamDownload = 'https://appflowy.com/download';

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Your Download Is Starting | AppFlowy',
    description:
      'Choose an original AppFlowy installer, or visit the separate Hambaft downloads page.',
    alternates: {
      canonical: upstreamDownload,
    },
    robots: {
      index: false,
      follow: true,
    },
  };
}

function Page() {
  return (
    <div className={'download-progress-page'}>
      <div className={'page-blob page-blob-left'} />
      <div className={'page-blob page-blob-right'} />
      <aside lang='fa' dir='rtl' className='z-10 mx-4 mt-24 max-w-[800px] rounded-xl border border-border bg-gray-50 p-4 text-start sm:mx-8'
        data-testid='hambaft-legacy-download-notice'
      >
        <p className='text-sm leading-7 text-text-secondary'>
          این مسیر برای فایل‌های نصب AppFlowy است. از اینجا فایل نصب هم‌بافت دریافت نمی‌شود.
        </p>
        <Link href='/download' className='mt-2 inline-flex min-h-9 items-center rounded text-sm font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
          دیدن وضعیت نسخه‌های هم‌بافت
        </Link>
      </aside>
      <Downloading />
    </div>
  );
}

export default Page;
