import { guideArticles } from '@/lib/hambaft-guide';
import { hambaftPageMetadata } from '@/lib/hambaft-site-metadata';
import GuideSearch from '@/components/guide/guide-search';

const path = '/guide';
const title = 'راهنمای هم‌بافت';
const description = 'راهنمای فارسی شروع کار با هم‌بافت؛ از ساخت صفحه و فضا تا همکاری و دیتابیس.';

export const metadata = hambaftPageMetadata(path, title, description);

export default function GuideIndexPage() {
  return (
    <section
      lang='fa'
      dir='rtl'
      aria-labelledby='hambaft-guide-index-title'
      data-testid='hambaft-guide-index'
      className='mx-auto w-full max-w-[1120px] px-4 pb-20 pt-28 sm:px-8 sm:pt-36'
    >
      <header className='mx-auto max-w-3xl text-center'>
        <p className='text-sm font-semibold text-text-secondary'>مرکز راهنمای هم‌بافت</p>
        <h1 id='hambaft-guide-index-title' className='text-style-h1 mt-3 font-bold text-text-primary'>راهنمای شروع کار با هم‌بافت</h1>
        <p className='mt-4 text-base leading-8 text-text-secondary'>
          از ساخت اولین صفحه تا سازمان‌دهی فضاها، همکاری با دیگران و کار با دیتابیس‌ها.
        </p>
        <a
          href='/guide/getting-started-hambaft'
          className='min-h-11 mt-6 inline-flex items-center rounded-lg bg-night-blue px-5 py-2.5 text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'
        >
          رفتن به راهنمای شروع
        </a>
      </header>
      <GuideSearch articles={guideArticles} />
    </section>
  );
}
