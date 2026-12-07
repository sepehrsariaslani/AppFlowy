import UpstreamCatalogNotice from '@/components/template-center/upstream-catalog-notice';
import SeoData from '@/components/layout/seo-data';
import TemplateHome from '@/components/template-center/template-home';
import { TemplateSlugProvider } from '@/components/template-center/template-slug-context';
import { TemplatesProvider } from '@/components/template-center/templates-context';
import { categorySlug } from '@/components/template-center/utils';
import { TemplateCategory, TemplateSummary } from '@/lib/interface';
import { generateBreadcrumbSchema } from '@/lib/schema';
import { hambaftSiteOrigin, isMarketingPreview } from '@/lib/hambaft-site-metadata';
import { Metadata } from 'next';
import React from 'react';

const upstreamCatalog = 'https://appflowy.com';

export function categoryMetadata(category: TemplateCategory): Metadata {
  const title = hambaftSiteOrigin
    ? `${category.name} | گالری قالب‌های هم‌بافت`
    : `دستهٔ قالب‌های AppFlowy: ${category.name}`;
  const description = hambaftSiteOrigin
    ? `قالب‌های دستهٔ ${category.name} را در گالری هم‌بافت ببینید و به فضای کاری خود اضافه کنید.`
    : 'این دسته از کاتالوگ اصلی AppFlowy است؛ فایل‌های فارسی هم‌بافت جداگانه ارائه می‌شوند.';
  const canonicalUrl = `${hambaftSiteOrigin ?? upstreamCatalog}/templates/${categorySlug(category.name)}`;
  const socialImage = hambaftSiteOrigin ? `${hambaftSiteOrigin}/hambaft-share` : '/hambaft-share';

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      type: 'website',
      siteName: hambaftSiteOrigin ? 'هم‌بافت' : 'AppFlowy',
      images: [
        {
          url: socialImage,
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [socialImage],
    },
    alternates: {
      canonical: canonicalUrl,
    },
    robots: { index: Boolean(hambaftSiteOrigin) && !isMarketingPreview, follow: !isMarketingPreview },
    keywords: hambaftSiteOrigin
      ? [`قالب ${category.name} هم‌بافت`, 'قالب هم‌بافت']
      : [`${category.name} templates`, 'AppFlowy templates', 'notion alternative templates'],
  };
}

function CategoryView({
  category,
  categories,
  templates,
  templateSlugs,
}: {
  category: TemplateCategory;
  categories: TemplateCategory[];
  templates: TemplateSummary[];
  templateSlugs: Record<string, string>;
}) {
  const categoryPath = `/templates/${categorySlug(category.name)}`;

  return (
    <div className='template-center template-home'>
      <SeoData
        id={`template-category-${categorySlug(category.name)}-ld-json`}
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'CollectionPage',
              name: hambaftSiteOrigin ? `قالب‌های ${category.name}` : `${category.name} templates`,
              description: category.description,
              url: `${hambaftSiteOrigin ?? upstreamCatalog}${categoryPath}`,
            },
            generateBreadcrumbSchema(
              [
                { name: hambaftSiteOrigin ? 'قالب‌ها' : 'Templates', path: '/templates' },
                {
                  name: hambaftSiteOrigin ? `قالب‌های ${category.name}` : `${category.name} templates`,
                  path: categoryPath,
                },
              ],
              hambaftSiteOrigin,
              hambaftSiteOrigin ? 'خانه' : undefined
            ),
          ],
        }}
      />
      <div className='mx-auto w-[calc(100%_-_32px)] max-w-[1160px] md:w-[calc(100%_-_48px)]'>
        <UpstreamCatalogNotice type='category' />
      </div>
      <div
        lang={hambaftSiteOrigin ? 'fa' : 'en'}
        dir={hambaftSiteOrigin ? 'rtl' : 'ltr'}
        className='w-full'
        data-testid={hambaftSiteOrigin ? 'hambaft-template-category' : 'upstream-template-catalog-content'}
      >
        <TemplateSlugProvider slugs={templateSlugs}>
          <TemplatesProvider
            key={category.id}
            selectedCategoryId={category.id}
            categoryTemplates={templates}
            categories={categories}
          >
            <TemplateHome />
          </TemplatesProvider>
        </TemplateSlugProvider>
      </div>
    </div>
  );
}

export default CategoryView;
