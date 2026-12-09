import Link from 'next/link';

import type { HambaftAudience } from '@/lib/hambaft-audiences';

const actionClass =
  'inline-flex min-h-11 items-center rounded-lg border border-border bg-white px-4 py-2 text-sm font-semibold text-text-primary transition-colors hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

export function HambaftWorkspaceSample({ audience }: { audience: HambaftAudience }) {
  return (
    <figure
      aria-label={audience.sample}
      data-testid={`hambaft-audience-preview-${audience.slug}`}
      className='overflow-hidden rounded-3xl border border-border bg-gray-50 p-2 sm:p-3'
    >
      <div className='overflow-hidden rounded-2xl border border-border bg-white shadow-sm'>
        <div className='flex min-h-12 items-center justify-between border-b border-border bg-gray-50 px-4 sm:px-5'>
          <div className='flex items-center gap-2' aria-hidden='true'>
            <span className='h-2.5 w-2.5 rounded-full border border-border bg-white' />
            <span className='h-2.5 w-2.5 rounded-full border border-border bg-white' />
            <span className='h-2.5 w-2.5 rounded-full border border-border bg-white' />
          </div>
          <p className='text-sm font-semibold text-text-primary'>{audience.workspace}</p>
          <span className='hidden rounded-full border border-border bg-white px-3 py-1 text-xs text-text-secondary sm:inline'>
            نمونهٔ نمایشی
          </span>
        </div>
        <div className='grid min-w-0 md:grid-cols-[180px_minmax(0,1fr)]'>
          <aside aria-label='نمونهٔ فهرست فضای کار' className='hidden border-l border-border bg-gray-50 p-4 md:block'>
            <p className='mb-3 text-xs font-semibold text-text-secondary'>فضای تیمی</p>
            <p className='rounded-lg bg-white px-3 py-2 text-sm font-semibold text-text-primary'>{audience.workspace}</p>
            <ul className='mt-2 space-y-1 text-sm text-text-secondary'>
              <li className='rounded-lg px-3 py-2'>مستندات و یادداشت‌ها</li>
              <li className='rounded-lg px-3 py-2'>برنامهٔ کارها</li>
              <li className='rounded-lg px-3 py-2'>فهرست درخواست‌ها</li>
            </ul>
          </aside>
          <div className='min-w-0 p-4 sm:p-6'>
            <div className='flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4'>
              <div>
                <p className='text-xs font-medium text-text-secondary'>{audience.label}</p>
                <h2 className='mt-1 text-lg font-bold text-text-primary sm:text-xl'>{audience.workspace}</h2>
              </div>
              <span className='rounded-full border border-border bg-gray-50 px-3 py-1 text-xs text-text-secondary md:hidden'>
                نمونهٔ نمایشی
              </span>
            </div>
            <div className='mt-4 hidden grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] gap-3 px-3 text-xs font-medium text-text-secondary sm:grid'>
              <span>کار</span>
              <span>گام بعد</span>
              <span>وضعیت</span>
            </div>
            <ul className='mt-2 divide-y divide-border'>
              {audience.rows.map((row) => (
                <li
                  key={row.task}
                  className='grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto]'
                >
                  <p className='min-w-0 break-words text-sm font-medium text-text-primary'>{row.task}</p>
                  <p className='order-last col-span-2 min-w-0 text-sm text-text-secondary sm:order-none sm:col-span-1'>
                    {row.next}
                  </p>
                  <span className='rounded-full border border-border bg-gray-50 px-2.5 py-1 text-xs text-text-secondary'>
                    {row.status}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <figcaption className='px-3 py-3 text-sm leading-7 text-text-secondary'>{audience.fit}</figcaption>
    </figure>
  );
}

export default function HambaftAudiencePage({ audience }: { audience: HambaftAudience }) {
  return (
    <main
      lang='fa'
      dir='rtl'
      data-testid={`hambaft-audience-page-${audience.slug}`}
      className='mx-auto w-full max-w-[1240px] px-4 pb-20 pt-28 sm:px-7 sm:pt-36'
    >
      <header className='mx-auto max-w-[820px] text-center'>
        <p className='text-sm font-semibold text-text-secondary'>{audience.label} · فضای کاری هم‌بافت</p>
        <h1 className='text-style-h1 mt-3 font-bold leading-tight text-text-primary'>{audience.title}</h1>
        <p className='mx-auto mt-4 max-w-[720px] text-base leading-8 text-text-secondary'>{audience.description}</p>
        <div className='mt-7 flex flex-wrap justify-center gap-3'>
          <Link
            href='/starter-kits'
            className='min-h-11 inline-flex items-center rounded-lg bg-night-blue px-5 py-3 text-sm font-semibold text-white hover:bg-night-blue/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'
          >
            دیدن فایل‌های شروع
          </Link>
          <Link href='/product' className={actionClass}>
            دیدن امکانات هم‌بافت
          </Link>
        </div>
      </header>

      <section aria-label={audience.sample} className='mt-10 sm:mt-14'>
        <HambaftWorkspaceSample audience={audience} />
      </section>

      <section aria-labelledby={`${audience.slug}-capabilities-title`} className='mt-14 sm:mt-20'>
        <header className='max-w-[740px]'>
          <h2 id={`${audience.slug}-capabilities-title`} className='text-style-h2 font-bold text-text-primary'>
            چند مسیر برای شروع
          </h2>
          <p className='mt-3 text-sm leading-7 text-text-secondary'>
            این مثال‌ها به قابلیت‌ها و راهنماهای موجود در هم‌بافت می‌رسند؛ هر صفحه دامنهٔ نسخهٔ فعلی را توضیح می‌دهد.
          </p>
        </header>
        <ul className='mt-6 grid gap-4 md:grid-cols-3'>
          {audience.capabilities.map((capability, index) => (
            <li key={capability.href}>
              <article className='flex h-full flex-col rounded-2xl border border-border bg-white p-5 sm:p-6'>
                <span className='text-xs font-semibold text-text-secondary'>
                  {new Intl.NumberFormat('fa-IR', { minimumIntegerDigits: 2 }).format(index + 1)}
                </span>
                <h3 className='text-style-h4 mt-3 font-bold text-text-primary'>{capability.title}</h3>
                <p className='mt-3 flex-1 text-sm leading-7 text-text-secondary'>{capability.description}</p>
                <Link
                  href={capability.href}
                  className='mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
                >
                  {capability.link}
                  <span aria-hidden='true'>←</span>
                </Link>
              </article>
            </li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby={`${audience.slug}-steps-title`}
        className='mt-14 border-y border-border py-12 sm:mt-20 sm:py-16'
      >
        <header className='max-w-[680px]'>
          <h2 id={`${audience.slug}-steps-title`} className='text-style-h2 font-bold text-text-primary'>
            با یک کار کوچک شروع کنید
          </h2>
          <p className='mt-3 text-sm leading-7 text-text-secondary'>
            لازم نیست همهٔ روندها را یک‌باره جابه‌جا کنید. یک مسیر را انتخاب کنید و بعد از ارزیابی، دامنه را گسترش دهید.
          </p>
        </header>
        <ol className='mt-6 grid gap-3 md:grid-cols-3'>
          {audience.steps.map((step, index) => (
            <li key={step.title} className='rounded-xl border border-border bg-gray-50 p-5'>
              <span className='text-sm font-semibold text-text-secondary'>
                گام {new Intl.NumberFormat('fa-IR').format(index + 1)}
              </span>
              <h3 className='mt-3 text-base font-bold text-text-primary'>{step.title}</h3>
              <p className='mt-2 text-sm leading-7 text-text-secondary'>{step.description}</p>
            </li>
          ))}
        </ol>
      </section>

      <section
        aria-labelledby={`${audience.slug}-scope-title`}
        className='mt-10 rounded-2xl border border-border bg-gray-50 p-5 sm:p-7'
      >
        <h2 id={`${audience.slug}-scope-title`} className='text-lg font-bold text-text-primary'>
          پیش از شروع این نکته را بدانید
        </h2>
        <p data-testid='hambaft-audience-scope' className='mt-3 text-sm leading-7 text-text-secondary'>
          {audience.scope}
        </p>
        <div className='mt-5 flex flex-wrap gap-3'>
          <Link href='/product/all-features' className={actionClass}>
            وضعیت کامل قابلیت‌ها
          </Link>
          <Link href='/download' className={actionClass}>
            بررسی نسخه‌ها
          </Link>
        </div>
      </section>
    </main>
  );
}
