import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import SeoData from '@/components/layout/seo-data';
import HambaftAudiencePage from '@/components/product/hambaft-audience-page';
import { getHambaftAudience, hambaftAudiences } from '@/lib/hambaft-audiences';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';

type AudiencePageParams = { params: { slug: string } };

export function generateStaticParams() {
  return hambaftAudiences.map(({ slug }) => ({ slug }));
}

export function generateMetadata({ params }: AudiencePageParams): Metadata {
  const audience = getHambaftAudience(params.slug);

  if (!audience) return {};

  return hambaftPageMetadata(`/for/${audience.slug}`, `${audience.label} | هم‌بافت`, audience.description);
}

export default function HambaftAudienceRoute({ params }: AudiencePageParams) {
  const audience = getHambaftAudience(params.slug);

  if (!audience) notFound();

  const path = `/for/${audience.slug}` as `/for/${string}`;
  const title = `${audience.label} | هم‌بافت`;

  return (
    <>
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, audience.description)} />
      <HambaftAudiencePage audience={audience} />
    </>
  );
}
