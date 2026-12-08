import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import ProductDetail from '@/components/product/product-detail';
import { getHambaftProductFeature, hambaftProductFeatures } from '@/lib/hambaft-product';
import { hambaftPageMetadata } from '@/lib/hambaft-site-metadata';

export function generateStaticParams() {
  return hambaftProductFeatures.map(({ slug }) => ({ slug }));
}

export function generateMetadata({ params }: { params: { slug: string } }): Metadata {
  const feature = getHambaftProductFeature(params.slug);

  if (!feature) return { title: 'صفحه پیدا نشد | هم‌بافت' };

  const path = `/product/${feature.slug}` as `/product/${string}`;

  return hambaftPageMetadata(path, `${feature.name} در هم‌بافت | فضای کار فارسی`, feature.description);
}

export default function ProductFeaturePage({ params }: { params: { slug: string } }) {
  const feature = getHambaftProductFeature(params.slug);

  if (!feature) notFound();

  return <ProductDetail feature={feature} />;
}
