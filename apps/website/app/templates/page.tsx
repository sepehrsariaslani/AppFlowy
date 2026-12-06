import UpstreamCatalogNotice from '@/components/template-center/upstream-catalog-notice';
import TemplateHome from '@/components/template-center/template-home';
import { TemplateSlugProvider } from '@/components/template-center/template-slug-context';
import { TemplatesProvider } from '@/components/template-center/templates-context';
import { getTemplateIndex } from '@/lib/template-slugs';
import { isMarketingPreview } from '@/lib/hambaft-site-metadata';
import { getCategories, getTemplateHomeList } from '@/lib/templateAPI';
import { Metadata } from 'next';
import React from 'react';
import '@/styles/template.scss';
import '@/styles/template-home.scss';

const upstreamTemplates = 'https://appflowy.com/templates';
const title = 'کاتالوگ قالب‌های AppFlowy و فایل‌های شروع هم‌بافت';
const description = 'قالب‌های پروژهٔ اصلی AppFlowy را از فایل‌های نمونهٔ رایگان و فارسی هم‌بافت جدا ببینید.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: upstreamTemplates },
  robots: { index: false, follow: !isMarketingPreview },
  openGraph: { type: 'website', url: upstreamTemplates, title, description, siteName: 'AppFlowy' },
  twitter: { card: 'summary', title, description },
};

async function Page() {
  if(process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE === 'phase-production-build') {
    return null;
  }

  // An API failure throws rather than 404ing: the index page always exists, so a 5xx
  // (retried by crawlers, and covered by the last good ISR page) is the honest answer.
  const { homepageTemplates, categories, templateSlugs } = await getData();

  return (
    <div className='template-center template-home'>
      <div className='mx-auto w-[calc(100%_-_32px)] max-w-[1160px] md:w-[calc(100%_-_48px)]'>
        <UpstreamCatalogNotice />
      </div>
      <div lang='en' dir='ltr' data-testid='upstream-template-catalog-content'>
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

  if(!homepageTemplates || !categories) {
    throw new Error('Failed to fetch templates');
  }

  return {
    homepageTemplates,
    categories,
    templateSlugs: viewIdToSlug,
  };
}
