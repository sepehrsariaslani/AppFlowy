import '@/styles/what-is-new.scss';
import type { Metadata } from 'next';
import Link from 'next/link';

import Versions from '@/components/what-is-new/versions';
import { fetchVersions } from '@/lib/githubAPI';
import { isMarketingPreview } from '@/lib/hambaft-site-metadata';
import { parseChangelog } from '@/lib/parseChangelog';

const upstreamReleases = 'https://appflowy.com/what-is-new';
const title = 'آرشیو نسخه‌های AppFlowy | جدا از تازه‌های هم‌بافت';
const description = 'یادداشت نسخه‌های پروژهٔ اصلی AppFlowy و پیوند جداگانهٔ تازه‌های هم‌بافت.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: upstreamReleases },
  robots: { index: false, follow: !isMarketingPreview },
  openGraph: {
    title,
    description,
    url: upstreamReleases,
    type: 'website',
    siteName: 'AppFlowy',
  },
  twitter: { card: 'summary', title, description },
};

export default async function LegacyReleasesPage() {
  const versions = await getData();

  return (
    <div className='what-is-new-page pt-[72px]'>
      <aside
        lang='fa'
        dir='rtl'
        data-testid='upstream-releases-notice'
        aria-labelledby='upstream-releases-title'
        className='mx-auto w-full max-w-[960px] border-b border-border bg-gray-50 px-4 py-4 text-start sm:px-6'
      >
        <h2 id='upstream-releases-title' className='font-semibold text-text-primary'>
          این تغییرها مربوط به AppFlowy است، نه هم‌بافت
        </h2>
        <p className='mt-1 text-sm leading-7 text-text-secondary'>
          شمارهٔ نسخه‌ها و فایل‌های نصب پایین مربوط به پروژهٔ اصلی‌اند. تازه‌های محصول هم‌بافت جداگانه منتشر می‌شوند.
        </p>
        <div className='mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm'>
          <Link href='/updates' className='font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
            رفتن به تازه‌های هم‌بافت
          </Link>
          <a href={upstreamReleases} className='font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
            صفحهٔ رسمی تازه‌های AppFlowy
          </a>
        </div>
      </aside>
      <header lang='fa' dir='rtl' className='w-full px-6 py-10 text-center sm:py-16'>
        <h1 className='text-style-h1 font-bold'>آرشیو نسخه‌های <bdi lang='en' dir='ltr'>AppFlowy</bdi></h1>
        <p className='mt-3 text-base text-text-secondary'>یادداشت‌های پروژهٔ اصلی به زبان انتشار نمایش داده می‌شوند.</p>
      </header>
      {versions.length > 0 ? (
        <div lang='en' dir='ltr' data-testid='upstream-release-list' className='content'>
          <Versions versions={versions.map(parseChangelog)} />
        </div>
      ) : (
        <div lang='fa' dir='rtl' data-testid='upstream-release-unavailable'
          className='mb-12 w-full max-w-[720px] px-4 text-center text-text-secondary'>
          <p>یادداشت نسخه‌های AppFlowy در این صفحه در دسترس نیستند.</p>
          <a href={upstreamReleases} className='mt-2 inline-flex min-h-11 items-center rounded font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
            خواندن یادداشت نسخه‌ها در سایت رسمی AppFlowy
          </a>
        </div>
      )}
    </div>
  );
}

async function getData() {
  try {
    return await fetchVersions();
  } catch {
    return [];
  }
}
