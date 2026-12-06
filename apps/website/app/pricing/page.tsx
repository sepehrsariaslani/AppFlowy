import { Metadata } from 'next';
import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import SeoData from '@/components/layout/seo-data';
import { PricingHeroContainer } from './components/pricing-hero-container';
import { AiPowerSection } from './components/ai-power-section';
import { QuestionsSection } from './components/questions-section';
import { QASection } from './components/qa-section';
import { PricingStateProvider } from './components/pricing-state-context';
import { TrustedBrandsSection } from './components/trusted-brands-section';
import { PricingCtaFooter } from './components/pricing-cta-footer';
import OpenGraphImage from '../../public/images/og-image.png';
import { getCloudProPricing } from './lib/billing-pricing';
import { CloudProPricing, getCloudProOffers } from './lib/cloud-pricing';

export const revalidate = 300;

const upstreamOrigin = 'https://appflowy.com';
const upstreamPricingUrl = `${upstreamOrigin}/pricing`;
const title = 'AppFlowy Pricing - Cloud & Self-hosted Plans';
const description =
  'Choose the perfect AppFlowy plan for your team.\nOpen source, true offline support, self-hosted, snappy performance, easy to use, and cross-platform.';

export async function generateMetadata(): Promise<Metadata> {
  return {
    title,
    description,
    robots: { index: false, follow: true },
    openGraph: {
      title,
      description,
      url: upstreamPricingUrl,
      type: 'website',
      siteName: 'AppFlowy',
      images: [
        {
          url: OpenGraphImage.src,
          width: 1200,
          height: 630,
          alt: 'AppFlowy Pricing Plans',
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
      canonical: upstreamPricingUrl,
    },
    keywords: [
      'AppFlowy pricing',
      'collaborative workspace pricing',
      'AI workspace plans',
      'self-hosted workspace',
      'cloud workspace',
      'team collaboration pricing',
      'notion alternative pricing',
      'free workspace tool',
      'enterprise workspace',
      'unlimited storage workspace',
    ].join(', '),
    category: 'Software as a Service',
    authors: [{ name: 'AppFlowy Team' }],
    creator: 'AppFlowy',
    publisher: 'AppFlowy',
  };
}

// Generate structured data for pricing page
function generatePricingSchema(pricing: CloudProPricing | null) {
  const webPageSchema = {
    '@type': 'WebPage',
    name: title,
    description,
    url: upstreamPricingUrl,
    mainEntity: {
      '@type': 'Product',
      name: 'AppFlowy',
      description: 'AI-powered collaborative workspace with cloud and self-hosted options',
      brand: {
        '@type': 'Brand',
        name: 'AppFlowy',
      },
      offers: [
        {
          '@type': 'Offer',
          name: 'Personal Plan',
          description: 'For personal productivity',
          price: '0',
          priceCurrency: 'USD',
          priceSpecification: {
            '@type': 'PriceSpecification',
            price: '0',
            priceCurrency: 'USD',
            billingIncrement: 'month',
          },
          eligibleQuantity: {
            '@type': 'QuantitativeValue',
            value: 1,
            unitText: 'workspace owner',
          },
        },
        ...getCloudProOffers(pricing),
        {
          '@type': 'Offer',
          name: 'Self-hosted Plans',
          description: 'Self-hosted plans from Free to Enterprise',
          priceRange: '$0-Contact us',
          priceCurrency: 'USD',
        },
      ],
    },
    publisher: {
      '@type': 'Organization',
      name: 'AppFlowy',
      logo: {
        '@type': 'ImageObject',
        url: `${upstreamOrigin}/appflowy.ico`,
      },
    },
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [webPageSchema],
  };
}

async function PricingPage() {
  const cloudProPricing = await getCloudProPricing();
  const pricingSchema = generatePricingSchema(cloudProPricing);

  return (
    <>
      <SeoData id='pricing-ld-json' data={pricingSchema} />
      <PricingStateProvider cloudProPricing={cloudProPricing}>
        {/* Opaque so the global body gradient in globals.scss does not show through. */}
        <div className='pricing-page bg-white pt-[72px]'>
          <aside lang='fa' dir='rtl' data-testid='upstream-pricing-notice' aria-labelledby='upstream-pricing-title'
            className='mx-auto mb-4 max-w-[960px] border-b border-border bg-gray-50 px-4 py-4 text-start sm:px-6'
          >
            <h2 id='upstream-pricing-title' className='font-semibold text-text-primary'>این تعرفه‌ها برای AppFlowy است، نه هم‌بافت</h2>
            <p className='mt-1 text-sm leading-7 text-text-secondary'>
              قیمت‌ها و اشتراک‌های پایین مربوط به خدمات AppFlowy است و برای حساب هم‌بافت معتبر نیست.
            </p>
            <div className='mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm'>
              <Link href='/plans' className='font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>رفتن به تعرفه‌های هم‌بافت</Link>
              <a href={upstreamPricingUrl} className='font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>صفحهٔ رسمی تعرفه‌های AppFlowy</a>
            </div>
          </aside>
          <PricingHeroContainer>
            <h1 className='pricing-hero-title mx-auto mb-0 flex h-[72px] flex-col items-center justify-center sm:h-[136px]'>
              <span className='w-full font-inter text-[28px] font-bold leading-9 tracking-[-0.03em] text-[#140F28] sm:hidden'>
                Your work solution Start free
              </span>
              <span className='hidden font-inter text-[44px] font-bold leading-[68px] tracking-[-0.03em] text-[#140F28] sm:block lg:text-[56px]'>
                Your work solution<br />Start free
              </span>
            </h1>
            <Image
              src='/images/pricing/hero-underline.svg'
              alt=''
              aria-hidden='true'
              width={280}
              height={10}
              className='pointer-events-none absolute left-1/2 top-[155px] z-10 hidden h-[10px] w-[280px] -translate-x-1/2 sm:top-[211px] sm:block'
            />
          </PricingHeroContainer>

          <AiPowerSection />
          <TrustedBrandsSection />
          <QuestionsSection />
          <QASection />
          <PricingCtaFooter />
        </div>
      </PricingStateProvider>
    </>
  );
}

export default PricingPage;
