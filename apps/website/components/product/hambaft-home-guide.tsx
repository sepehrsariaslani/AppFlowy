import Link from 'next/link';
import Image from 'next/image';

import { hambaftWorkspaceAction, hambaftWorkspaceUrl } from '@/lib/web-application';

export function HambaftProjectPreview() {
  return (
    <figure data-testid='hambaft-project-preview' aria-labelledby='hambaft-preview-title'
      className='w-full max-w-[1120px] rounded-3xl border border-border bg-gray-50 p-2 sm:p-3'
    >
      <a href='/images/hambaft-workspace-preview.png' target='_blank' rel='noopener noreferrer'
        aria-label='دیدن تصویر واقعی فضای کاری نمونه در اندازهٔ کامل'
        className='block overflow-hidden rounded-2xl border border-border bg-white shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'>
        <Image src='/images/hambaft-workspace-preview.png' alt='نمای واقعی فضای کاری هم‌بافت با اطلاعات نمونه'
          width={1440} height={800} sizes='(max-width: 767px) 100vw, 1120px' className='h-auto w-full' />
      </a>
      <figcaption className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-3 sm:px-4'>
        <p id='hambaft-preview-title' className='text-sm leading-7 text-text-secondary'>تصویر واقعی از فضای کاری هم‌بافت با اطلاعات نمونه</p>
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
