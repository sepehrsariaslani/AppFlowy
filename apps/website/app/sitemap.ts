import type { MetadataRoute } from 'next';

import { categorySlug } from '@/lib/template-canonical';
import { hambaftSiteOrigin, hambaftSitemap } from '@/lib/hambaft-site-metadata';
import { getTemplateIndex } from '@/lib/template-slugs';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = hambaftSitemap();
  if (!hambaftSiteOrigin) return pages;
  try {
    const { categories, viewIdToSlug } = await getTemplateIndex();
    const templates = Object.values(viewIdToSlug).map((slug) => ({
      url: new URL(`/templates/${slug}`, hambaftSiteOrigin).href,
    }));
    const categoryUrls = categories.map((category) => ({
      url: new URL(`/templates/${categorySlug(category.name)}`, hambaftSiteOrigin).href,
    }));

    // Different catalog names can normalize to the same category URL.
    const unique = new Map<string, MetadataRoute.Sitemap[number]>();
    for (const entry of [...pages, ...categoryUrls, ...templates]) {
      if (!unique.has(entry.url)) unique.set(entry.url, entry);
    }

    return [...unique.values()];
  } catch {
    return pages;
  }
}
