import UpstreamCatalogNotice from '@/components/template-center/upstream-catalog-notice';
import SeoData from '@/components/layout/seo-data';
import TemplateHome from '@/components/template-center/template-home';
import { TemplateSlugProvider } from '@/components/template-center/template-slug-context';
import { TemplatesProvider } from '@/components/template-center/templates-context';
import { categorySlug } from '@/components/template-center/utils';
import { TemplateCategory, TemplateSummary } from '@/lib/interface';
import { generateBreadcrumbSchema } from '@/lib/schema';
import { Metadata } from 'next';
import React from 'react';
import OpenGraphImage from '../../../../public/images/og-image.png';

const site_url = process.env.NEXT_PUBLIC_SITE_BASE_URL || 'https://appflowy.com';

export function categoryMetadata(category: TemplateCategory): Metadata {
  const title = `${category.name} Templates | AppFlowy`;
  const description = category.description.trim().slice(0, 160);
  const canonicalUrl = `${site_url}/templates/${categorySlug(category.name)}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      type: 'website',
      siteName: 'AppFlowy',
      images: [
        {
          url: OpenGraphImage.src,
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
      images: [OpenGraphImage.src],
    },
    alternates: {
      canonical: canonicalUrl,
    },
    keywords: [`${category.name} templates`, 'AppFlowy templates', 'notion alternative templates'],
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
              name: `${category.name} templates`,
              description: category.description,
              url: `${site_url}${categoryPath}`,
            },
            generateBreadcrumbSchema([
              { name: 'Templates', path: '/templates' },
              { name: `${category.name} templates`, path: categoryPath },
            ]),
          ],
        }}
      />
      <div className='mx-auto w-[calc(100%_-_32px)] max-w-[1160px] md:w-[calc(100%_-_48px)]'>
        <UpstreamCatalogNotice type='category' />
      </div>
      <div lang='en' dir='ltr' className='w-full' data-testid='upstream-template-catalog-content'>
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
