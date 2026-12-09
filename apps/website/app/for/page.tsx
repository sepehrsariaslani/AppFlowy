import Link from 'next/link';

import SeoData from '@/components/layout/seo-data';
import { HambaftWorkspaceSample } from '@/components/product/hambaft-audience-page';
import { hambaftAudiences } from '@/lib/hambaft-audiences';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';

const path = '/for';
const title = 'هم‌بافت برای تیم‌ها | راهکارهای کاری فارسی';
const description = 'نمونه‌های کاربرد هم‌بافت برای کسب‌وکارهای کوچک، استارتاپ‌ها، تیم‌های سازمانی و گروه‌های توسعه.';

export const metadata = hambaftPageMetadata(path, title, description);

export default function HambaftForTeamsPage() {
  return (
    <main
      lang='fa'
      dir='rtl'
      data-testid='hambaft-for-teams'
      className='mx-auto w-full max-w-[1240px] px-4 pb-20 pt-28 sm:px-7 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, description)} />
      <header className='mx-auto max-w-[840px] text-center'>
        <p className='text-sm font-semibold text-text-secondary'>مسیرهای کاری هم‌بافت</p>
        <h1 className='text-style-h1 mt-3 font-bold leading-tight text-text-primary'>
          یک فضای کاری، برای شیوه‌های مختلف کار تیم
        </h1>
        <p className='mx-auto mt-4 max-w-[700px] text-base leading-8 text-text-secondary'>
          از نمونه‌های فارسی شروع کنید، امکانات مرتبط را ببینید و پیش از انتخاب، محدودیت‌های نسخهٔ موردنیازتان را بررسی
          کنید.
        </p>
        <Link
          href='/use-cases'
          className='mt-6 inline-flex min-h-11 items-center rounded-lg bg-night-blue px-5 py-3 text-sm font-semibold text-white hover:bg-night-blue/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'
        >
          دیدن همهٔ نمونه‌های کاربردی
        </Link>
      </header>

      <ul className='mt-10 grid gap-5 lg:grid-cols-2 sm:mt-14'>
        {hambaftAudiences.map((audience) => (
          <li key={audience.slug}>
            <article className='h-full rounded-2xl border border-border bg-white p-3 sm:p-4'>
              <HambaftWorkspaceSample audience={audience} />
              <div className='px-2 pb-2 pt-5 sm:px-3'>
                <p className='text-sm font-semibold text-text-secondary'>{audience.label}</p>
                <h2 className='text-style-h4 mt-2 font-bold text-text-primary'>{audience.title}</h2>
                <p className='mt-3 text-sm leading-7 text-text-secondary'>{audience.description}</p>
                <Link
                  href={`/for/${audience.slug}`}
                  className='mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
                >
                  دیدن مسیر ویژهٔ {audience.label}
                  <span aria-hidden='true'>←</span>
                </Link>
              </div>
            </article>
          </li>
        ))}
      </ul>
      <p className='mx-auto mt-8 max-w-[780px] text-center text-sm leading-7 text-text-secondary'>
        پیش‌نمایش‌ها برای توضیح مسیرها ساخته شده‌اند و داده یا داستان مشتری واقعی نیستند.
      </p>
    </main>
  );
}
