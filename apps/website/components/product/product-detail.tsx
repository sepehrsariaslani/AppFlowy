import Link from 'next/link';

import SeoData from '@/components/layout/seo-data';
import { hambaftProductFeatures, type HambaftProductFeature } from '@/lib/hambaft-product';
import { hambaftPageSchema } from '@/lib/hambaft-site-metadata';
import { hambaftWorkspaceAction } from '@/lib/web-application';

export default function ProductDetail({ feature }: { feature: HambaftProductFeature }) {
  const path = `/product/${feature.slug}` as `/product/${string}`;
  const title = `${feature.name} در هم‌بافت | فضای کار فارسی`;
  const description = feature.description;
  const primaryAction = feature.primaryAction ?? hambaftWorkspaceAction;
  const related = feature.relatedSlugs
    ? feature.relatedSlugs
        .map((slug) => hambaftProductFeatures.find((item) => item.slug === slug))
        .filter((item): item is HambaftProductFeature => Boolean(item))
    : hambaftProductFeatures.filter((item) => item.slug !== feature.slug).slice(0, 2);

  return (
    <main
      lang='fa'
      dir='rtl'
      data-testid={`hambaft-product-detail-${feature.slug}`}
      className='mx-auto w-full max-w-[1200px] px-4 pb-20 pt-24 sm:px-7 sm:pt-32'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, description)} />
      <nav aria-label='مسیر صفحه' className='mb-8 text-sm text-text-secondary'>
        <Link href='/' className='rounded underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
          خانه
        </Link>
        <span aria-hidden='true' className='px-2'>
          /
        </span>
        <Link
          href='/product'
          className='rounded underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
        >
          امکانات محصول
        </Link>
        <span aria-hidden='true' className='px-2'>
          /
        </span>
        <span aria-current='page' className='text-text-primary'>
          {feature.name}
        </span>
      </nav>

      <div className='grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(360px,0.9fr)] lg:gap-16'>
        <header className='max-w-[680px]'>
          <p className='text-sm font-semibold text-text-secondary'>{feature.category}</p>
          <h1 className='text-style-h1 mt-4 font-bold leading-tight text-text-primary'>{feature.title}</h1>
          <p className='mt-5 text-base leading-8 text-text-secondary'>{feature.description}</p>
          <div className='mt-7 flex flex-wrap gap-3'>
            <Link
              href={primaryAction.href}
              data-testid={`hambaft-product-${feature.slug}-primary-action`}
              className='min-h-11 inline-flex items-center rounded-lg bg-night-blue px-5 py-3 text-sm font-semibold text-white hover:bg-night-blue/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'
            >
              {primaryAction.label}
            </Link>
            <Link
              href={feature.nextStep.href}
              className='min-h-11 inline-flex items-center rounded-lg border border-border bg-white px-5 py-3 text-sm font-semibold text-text-primary hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'
            >
              {feature.nextStep.label}
            </Link>
          </div>
        </header>

        <figure
          aria-labelledby='hambaft-product-preview-title'
          className='rounded-2xl border border-border bg-white p-4 shadow-sm sm:p-6'
        >
          <figcaption className='flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4'>
            <div>
              <p className='text-xs text-text-secondary'>نمونهٔ نمایشی</p>
              <h2 id='hambaft-product-preview-title' className='mt-1 text-base font-bold text-text-primary'>
                {feature.exampleTitle}
              </h2>
            </div>
            <span
              aria-hidden='true'
              className='rounded-full border border-border bg-gray-50 px-3 py-1 text-xs text-text-secondary'
            >
              هم‌بافت
            </span>
          </figcaption>
          <dl className='divide-y divide-border'>
            {feature.exampleRows.map((row) => (
              <div key={row.label} className='grid grid-cols-[minmax(92px,0.65fr)_minmax(0,1.35fr)] gap-3 py-4 text-sm'>
                <dt className='text-text-secondary'>{row.label}</dt>
                <dd className='break-words font-medium text-text-primary'>{row.value}</dd>
              </div>
            ))}
          </dl>
        </figure>
      </div>

      <section
        aria-labelledby='hambaft-product-details-title'
        className='mt-16 border-t border-border pt-12 sm:mt-20 sm:pt-16'
      >
        <div className='max-w-[680px]'>
          <h2 id='hambaft-product-details-title' className='text-style-h2 font-bold text-text-primary'>
            این بخش چه کمکی به کار تیم می‌کند؟
          </h2>
        </div>
        <div className='mt-7 grid gap-4 md:grid-cols-3'>
          {feature.details.map((detail, index) => (
            <article key={detail.title} className='rounded-xl border border-border bg-white p-5 sm:p-6'>
              <span className='text-sm font-semibold text-text-secondary'>۰{index + 1}</span>
              <h3 className='mt-3 text-base font-bold text-text-primary'>{detail.title}</h3>
              <p className='mt-2 text-sm leading-7 text-text-secondary'>{detail.body}</p>
            </article>
          ))}
        </div>
      </section>

      <aside aria-label='دامنهٔ نسخهٔ فعلی' className='mt-8 rounded-xl border border-border bg-gray-50 p-4 sm:p-5'>
        <h2 className='font-semibold text-text-primary'>وضعیت نسخهٔ فعلی</h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>{feature.currentScope}</p>
        <Link
          href='/updates'
          className='min-h-9 mt-3 inline-flex items-center rounded text-sm font-semibold text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
        >
          دیدن تازه‌های ثبت‌شدهٔ هم‌بافت
        </Link>
      </aside>

      <section aria-labelledby='hambaft-product-related-title' className='mt-14'>
        <div className='flex flex-wrap items-end justify-between gap-4'>
          <h2 id='hambaft-product-related-title' className='text-style-h3 font-bold text-text-primary'>
            بخش‌های دیگر هم‌بافت
          </h2>
          <Link
            href='/product'
            className='text-sm font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
          >
            دیدن همهٔ امکانات
          </Link>
        </div>
        <div className='mt-5 grid gap-3 sm:grid-cols-2'>
          {related.map((item) => (
            <Link
              key={item.slug}
              href={`/product/${item.slug}`}
              className='rounded-xl border border-border bg-white p-4 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
            >
              <span className='font-semibold text-text-primary'>{item.name}</span>
              <span className='mt-1 block text-sm leading-6 text-text-secondary'>{item.description}</span>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
