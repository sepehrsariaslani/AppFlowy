import UpstreamCatalogNotice from '@/components/template-center/upstream-catalog-notice';
import TemplateHome from '@/components/template-center/template-home';
import { TemplateSlugProvider } from '@/components/template-center/template-slug-context';
import { TemplatesProvider } from '@/components/template-center/templates-context';
import { getTemplateIndex } from '@/lib/template-slugs';
import { hambaftSiteOrigin, isMarketingPreview } from '@/lib/hambaft-site-metadata';
import { getCategories, getTemplateHomeList } from '@/lib/templateAPI';
import { Metadata } from 'next';
import React from 'react';
import '@/styles/template.scss';
import '@/styles/template-home.scss';

const upstreamTemplates = 'https://appflowy.com/templates';
const canonicalTemplates = hambaftSiteOrigin ? `${hambaftSiteOrigin}/templates` : upstreamTemplates;
const title = hambaftSiteOrigin ? 'گالری قالب‌های هم‌بافت' : 'کاتالوگ قالب‌های AppFlowy و فایل‌های شروع هم‌بافت';
const description = hambaftSiteOrigin
  ? 'قالب‌های آمادهٔ هم‌بافت را جست‌وجو کنید، جزئیات و پیش‌نمایش هرکدام را ببینید و به فضای کاری خود اضافه کنید.'
  : 'قالب‌های پروژهٔ اصلی AppFlowy را از فایل‌های نمونهٔ رایگان و فارسی هم‌بافت جدا ببینید.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: canonicalTemplates },
  robots: { index: Boolean(hambaftSiteOrigin) && !isMarketingPreview, follow: !isMarketingPreview },
  openGraph: {
    type: 'website',
    url: canonicalTemplates,
    title,
    description,
    siteName: hambaftSiteOrigin ? 'هم‌بافت' : 'AppFlowy',
  },
  twitter: { card: 'summary', title, description },
};

async function Page() {
  if (process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE === 'phase-production-build') {
    return null;
  }

  // Keep the existing AppFlowy catalog failure behavior; Hambaft shows an explicit
  // recoverable message while its separately configured catalog API is unavailable.
  let data: Awaited<ReturnType<typeof getData>>;
  try {
    data = await getData();
  } catch (error) {
    if (!hambaftSiteOrigin) throw error;
    return (
      <section lang='fa' dir='rtl' aria-labelledby='hambaft-template-gallery-title' className='mx-auto w-full max-w-[1160px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'>
        <h1 id='hambaft-template-gallery-title' className='text-style-h1 font-bold text-text-primary'>گالری قالب‌های هم‌بافت</h1>
        <p role='status' data-testid='hambaft-template-gallery-error' className='mt-4 leading-8 text-text-secondary'>
          دریافت قالب‌ها فعلاً ممکن نیست. کمی بعد دوباره تلاش کنید یا فایل‌های شروع را ببینید.
        </p>
        <a href='/starter-kits' className='mt-4 inline-flex underline underline-offset-4'>
          دیدن فایل‌های شروع
        </a>
      </section>
    );
  }
  const { homepageTemplates, categories, templateSlugs } = data;

  return (
    <div className='template-center template-home'>
      <div className='mx-auto w-[calc(100%_-_32px)] max-w-[1160px] md:w-[calc(100%_-_48px)]'>
        <UpstreamCatalogNotice />
      </div>
      <div
        lang={hambaftSiteOrigin ? 'fa' : 'en'}
        dir={hambaftSiteOrigin ? 'rtl' : 'ltr'}
        data-testid={hambaftSiteOrigin ? 'hambaft-template-gallery' : 'upstream-template-catalog-content'}
      >
        <TemplateSlugProvider slugs={templateSlugs}>
          <TemplatesProvider homepageTemplates={homepageTemplates} categories={categories}>
            <TemplateHome />
          </TemplatesProvider>
        </TemplateSlugProvider>
      </div>
    </div>
  );
}

export default Page;

export const revalidate = 10;

async function getData() {
  // Cards link by slug, so the view_id -> slug map has to reach the client alongside them.
  const [homepageTemplates, categories, { viewIdToSlug }] = await Promise.all([
    getTemplateHomeList(),
    getCategories(),
    getTemplateIndex(),
  ]);

  if (!homepageTemplates || !categories) {
    throw new Error('Failed to fetch templates');
  }

  return {
    homepageTemplates,
    categories,
    templateSlugs: viewIdToSlug,
  };
}
