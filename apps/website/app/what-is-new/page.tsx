import '@/styles/what-is-new.scss';
import type { Metadata } from 'next';
import Link from 'next/link';

import GetStart from '@/components/product/get-start';
import Versions from '@/components/what-is-new/versions';
import { whatIsNewConfig } from '@/lib/config/pages';
import { fetchVersions } from '@/lib/githubAPI';
import { isMarketingPreview } from '@/lib/hambaft-site-metadata';
import { parseChangelog } from '@/lib/parseChangelog';

const upstreamReleases = 'https://appflowy.com/what-is-new';
const title = "What's New: Latest Releases and Updates | AppFlowy";
const description =
  'The latest AppFlowy releases, updates and fixes across desktop and mobile.';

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
      <div lang='en' dir='ltr'>
        <div className='w-full px-6 py-[80px] text-center max-sm:py-[60px]'>
          <h1 className='z-10 text-center text-style-h1 font-bold'>{whatIsNewConfig.title}</h1>
          <p className='mt-3 text-[16px] font-normal text-[#5a5a5a]'>{whatIsNewConfig.subtitle}</p>
        </div>
        <div className='content'>
          {versions.length > 0 ? (
            <Versions versions={versions.map(parseChangelog)} />
          ) : (
            <p className='px-4 pb-6 text-center'>
              Release notes are currently unavailable here.{' '}
              <a href={upstreamReleases} className='underline underline-offset-4'>
                Read the official AppFlowy release notes
              </a>
            </p>
          )}
        </div>
        <GetStart />
      </div>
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
