import type { MetadataRoute } from 'next';

import { hambaftRobots } from '@/lib/hambaft-site-metadata';

export default function robots(): MetadataRoute.Robots {
  return hambaftRobots();
}
