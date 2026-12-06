import Link from 'next/link';
import TemplateHome from '@/components/template-center/template-home';
import { TemplateSlugProvider } from '@/components/template-center/template-slug-context';
import { TemplatesProvider } from '@/components/template-center/templates-context';
import { getTemplateIndex } from '@/lib/template-slugs';
import { getCategories, getTemplateHomeList } from '@/lib/templateAPI';
import { Metadata } from 'next';
import React from 'react';
import '@/styles/template.scss';
import '@/styles/template-home.scss';

const site_url = process.env.NEXT_PUBLIC_SITE_BASE_URL || 'https://appflowy.com';

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Free Templates for Docs, Wikis and Projects | AppFlowy',
    description:
      'Browse free AppFlowy templates for documents, team wikis, project boards and databases. Add a ready-made setup to your workspace and start working right away.',
    alternates: {
      canonical: `${site_url}/templates`,
    },
  };
}

async function Page() {
  if(process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE === 'phase-production-build') {
    return null;
  }

  // An API failure throws rather than 404ing: the index page always exists, so a 5xx
  // (retried by crawlers, and covered by the last good ISR page) is the honest answer.
  const { homepageTemplates, categories, templateSlugs } = await getData();

  return (
    <div className='template-center template-home'>
      <aside lang='fa' dir='rtl' data-testid='upstream-template-catalog-notice'
        aria-labelledby='upstream-template-catalog-title'
        className='mx-auto w-[calc(100%_-_32px)] max-w-[1160px] rounded-xl border border-border bg-gray-50 p-4 text-start md:w-[calc(100%_-_48px)] md:p-5'>
        <h2 id='upstream-template-catalog-title' className='font-semibold text-text-primary'>
          این فهرست، کاتالوگ قالب‌های <bdi lang='en' dir='ltr'>AppFlowy</bdi> است
        </h2>
        <p className='mt-1 text-sm leading-7 text-text-secondary'>
          قالب‌ها و دسته‌بندی‌های پایین مربوط به پروژهٔ اصلی‌اند. فایل‌های فارسی هم‌بافت را جداگانه می‌توانید ببینید و دریافت کنید.
        </p>
        <div className='mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm'>
          <Link href='/starter-kits' className='font-medium underline underline-offset-4'>قالب‌های شروع هم‌بافت</Link>
          <a href='https://appflowy.com/templates' className='font-medium underline underline-offset-4'>کاتالوگ رسمی AppFlowy</a>
        </div>
      </aside>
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
