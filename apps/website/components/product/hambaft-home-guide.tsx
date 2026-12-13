import Link from 'next/link';

import { hambaftWorkspaceAction, hambaftWorkspaceUrl } from '@/lib/web-application';

const previewRows = [
  { task: 'آماده‌سازی کاتالوگ', next: 'بازبینی عکس‌ها', status: 'در حال انجام' },
  { task: 'بازبینی صفحهٔ محصول', next: 'تأیید متن و قیمت', status: 'در انتظار' },
  { task: 'ثبت فهرست محصولات', next: 'فهرست بررسی شده', status: 'انجام شد' },
] as const;

export function HambaftProjectPreview() {
  return (
    <figure data-testid='hambaft-project-preview' aria-labelledby='hambaft-preview-title'
      className='w-full max-w-[1120px] rounded-3xl border border-border bg-gray-50 p-2 sm:p-3'
    >
      <div className='overflow-hidden rounded-2xl border border-border bg-white shadow-sm'>
        <div className='flex min-h-12 items-center justify-between border-b border-border bg-gray-50 px-4 sm:px-5'>
          <div className='flex items-center gap-2' aria-hidden='true'>
            <span className='h-2.5 w-2.5 rounded-full border border-border bg-white' />
            <span className='h-2.5 w-2.5 rounded-full border border-border bg-white' />
            <span className='h-2.5 w-2.5 rounded-full border border-border bg-white' />
          </div>
          <p className='text-sm font-medium text-text-secondary'>فضای کار هم‌بافت</p>
          <span className='hidden text-xs text-text-secondary sm:inline'>پیش‌نمایش یک پروژه</span>
        </div>
        <div className='grid min-w-0 sm:grid-cols-[190px_minmax(0,1fr)]'>
          <aside aria-label='نمونهٔ فهرست فضای کار' className='hidden border-l border-border bg-gray-50 p-4 sm:block'>
            <p className='mb-3 text-xs font-semibold text-text-secondary'>فضای تیمی</p>
            <div className='rounded-lg bg-white px-3 py-2 text-sm font-semibold text-text-primary'>پروژه‌های فروشگاه</div>
            <div className='mt-2 space-y-1 text-sm text-text-secondary'>
              <p className='rounded-lg px-3 py-2'>مستندات تیم</p>
              <p className='rounded-lg px-3 py-2'>یادداشت‌ها</p>
              <p className='rounded-lg px-3 py-2'>برنامهٔ محتوا</p>
            </div>
          </aside>
          <div className='min-w-0 p-4 sm:p-7'>
            <div className='flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4'>
              <div>
                <p className='text-xs font-medium text-text-secondary'>پروژهٔ نمونه</p>
                <h2 id='hambaft-preview-title' className='mt-1 text-lg font-bold text-text-primary sm:text-xl'>آماده‌سازی فروشگاه</h2>
              </div>
              <span className='rounded-full border border-border bg-gray-50 px-3 py-1 text-xs text-text-secondary'>نمونهٔ نمایشی</span>
            </div>
            <div className='mt-4 hidden grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] gap-3 px-3 text-xs font-medium text-text-secondary sm:grid'>
              <span>کار</span><span>گام بعد</span><span>وضعیت</span>
            </div>
            <ul className='mt-2 divide-y divide-border'>
              {previewRows.map(({ task, next, status }) => (
                <li key={task} className='grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto]'>
                  <p className='min-w-0 break-words text-sm font-medium text-text-primary'>{task}</p>
                  <p className='order-last col-span-2 min-w-0 text-sm text-text-secondary sm:order-none sm:col-span-1'>{next}</p>
                  <span className='rounded-full border border-border bg-gray-50 px-2.5 py-1 text-xs text-text-secondary'>{status}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <figcaption className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-3 sm:px-4'>
        <p className='text-sm leading-7 text-text-secondary'>برای ساخت یک جدول مشابه، از فایل نمونهٔ رایگان شروع کنید.</p>
        <Link href='/starter-kits#starter-projects' data-testid='hambaft-preview-project-starter'
          className='inline-flex min-h-11 items-center rounded text-sm font-medium text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
          دیدن فایل نمونهٔ کارهای پروژه
        </Link>
      </figcaption>
    </figure>
  );
}

export default function HambaftHomeGuide() {
  return (
    <section id='hambaft-guide' aria-labelledby='hambaft-guide-title'
      className='mx-auto w-full max-w-[1120px] px-4 py-10 sm:px-7 md:py-14'
    >
      <h2 id='hambaft-guide-title' className='text-style-h2 font-bold text-text-primary'>برای شروع با هم‌بافت</h2>
      <div className='mt-6 grid gap-3'>
        <details className='rounded-xl border border-border bg-white p-4 sm:p-5'>
          <summary className='cursor-pointer rounded text-sm font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
            برای اولین پروژه چه چیزهایی ثبت کنم؟
          </summary>
          <p className='mt-3 text-sm leading-7 text-text-secondary'>
            سه کار واقعی را در جدول پروژه ثبت کنید و به هرکدام وضعیت، مسئول و موعد بدهید. برای مرور کارها بر اساس وضعیت، همان جدول را در نمای برد باز کنید.
          </p>
          <Link className='mt-3 inline-flex min-h-11 items-center rounded text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
            href='/use-cases/project-management'>
            دیدن نمونهٔ مدیریت پروژه
          </Link>
        </details>
        <details className='rounded-xl border border-border bg-white p-4 sm:p-5'>
          <summary className='cursor-pointer rounded text-sm font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
            از کجا وارد نسخهٔ وب شوم؟
          </summary>
          {hambaftWorkspaceUrl ? (
            <Link data-testid='hambaft-guide-workspace' className='mt-3 inline-block text-sm font-medium underline underline-offset-4' href={hambaftWorkspaceAction.href}>
              {hambaftWorkspaceAction.label}
            </Link>
          ) : (
            <p data-testid='hambaft-guide-workspace-unavailable' className='mt-3 text-sm leading-7 text-text-secondary'>
              لینک مستقیم ورود به هم‌بافت هنوز در این سایت فعال نشده است.
            </p>
          )}
        </details>
        <details className='rounded-xl border border-border bg-white p-4 sm:p-5'>
          <summary className='cursor-pointer rounded text-sm font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
            تعرفه‌ها را از کجا ببینم؟
          </summary>
          <Link className='mt-3 inline-block text-sm font-medium underline underline-offset-4' href='/plans'>
            دیدن وضعیت تعرفه‌های هم‌بافت
          </Link>
        </details>
      </div>
      <div className='mt-5 flex flex-wrap gap-x-5 gap-y-2'>
        <Link className='inline-flex rounded text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2' href='/product'>
          دیدن همهٔ امکانات هم‌بافت
        </Link>
        <a href='/use-cases/project-management' data-testid='hambaft-project-guide-link'
          className='inline-flex rounded text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
          راهنمای مدیریت پروژه
        </a>
        <Link href='/help' className='inline-flex rounded text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
          دیدن راهنمای کامل هم‌بافت
        </Link>
      </div>
    </section>
  );
}
