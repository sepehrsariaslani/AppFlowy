import Link from 'next/link';

import { hambaftProductFeatures } from '@/lib/hambaft-product';

export default function ProductCards() {
  return (
    <div className='grid gap-4 sm:grid-cols-2 lg:grid-cols-3' data-testid='hambaft-product-cards'>
      {hambaftProductFeatures.map((feature, index) => (
        <Link
          key={feature.slug}
          href={`/product/${feature.slug}`}
          data-testid={`hambaft-product-card-${feature.slug}`}
          className='group flex min-h-[245px] flex-col rounded-2xl border border-border bg-white p-5 text-start transition-colors hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 sm:p-6'
        >
          <div className='flex items-center justify-between gap-3'>
            <span className='min-w-9 inline-flex h-9 items-center justify-center rounded-full border border-border bg-gray-50 px-2 text-sm font-semibold text-text-secondary'>
              {String(index + 1).replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)])}
            </span>
            <span className='text-xs font-medium text-text-secondary'>{feature.category}</span>
          </div>
          <h3 className='text-style-h4 mt-5 font-bold text-text-primary group-hover:underline group-hover:underline-offset-4'>
            {feature.name}
          </h3>
          <p className='mt-3 text-sm leading-7 text-text-secondary'>{feature.description}</p>
          <span className='mt-auto pt-5 text-sm font-semibold text-text-primary'>دیدن جزئیات ←</span>
        </Link>
      ))}
      <Link
        href='/templates'
        data-testid='hambaft-product-card-templates'
        className='group flex min-h-[245px] flex-col rounded-2xl border border-border bg-gray-50 p-5 text-start transition-colors hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 sm:p-6'
      >
        <span className='text-sm font-medium text-text-secondary'>شروع سریع</span>
        <h3 className='text-style-h4 mt-5 font-bold text-text-primary group-hover:underline group-hover:underline-offset-4'>
          قالب‌های آماده
        </h3>
        <p className='mt-3 text-sm leading-7 text-text-secondary'>
          نمونه‌های فارسی را ببینید و از الگویی متناسب با کارتان شروع کنید.
        </p>
        <span className='mt-auto pt-5 text-sm font-semibold text-text-primary'>رفتن به گالری قالب‌ها ←</span>
      </Link>
    </div>
  );
}
