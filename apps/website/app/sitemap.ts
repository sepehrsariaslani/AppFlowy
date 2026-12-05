import type { MetadataRoute } from 'next';

import { hambaftSitemap } from '@/lib/hambaft-site-metadata';

export default function sitemap(): MetadataRoute.Sitemap {
  return hambaftSitemap();
}
