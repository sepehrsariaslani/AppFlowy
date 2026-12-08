import Link from 'next/link';

import CopyHambaftWorkspaceLink from './copy-workspace-link';

import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';
import { hambaftWorkspaceAction, hambaftWorkspaceUrl } from '@/lib/web-application';

const title = 'دانلود و نسخه‌های هم‌بافت | Hambaft';
const description = 'وضعیت نسخهٔ وب و لینک نصب هم‌بافت برای دسکتاپ و موبایل را ببینید.';

export const metadata = hambaftPageMetadata('/download', title, description);

const workspaceAddress = hambaftWorkspaceUrl ? new URL(hambaftWorkspaceUrl) : null;
// The configured entry may include a redirect or a private invitation query.
// Do not offer it as a shareable address unless it is a plain public entry.
const shareableWorkspace =
  workspaceAddress && !workspaceAddress.search && !workspaceAddress.hash ? workspaceAddress.href : null;

const desktop = [
  { id: 'macOS', label: 'مک', platform: 'macOS' },
  { id: 'Windows', label: 'ویندوز', platform: 'Windows' },
  { id: 'Linux', label: 'لینوکس', platform: 'Linux' },
] as const;
const mobile = [
  { id: 'ios', label: 'آی‌اواس', platform: 'iOS' },
  { id: 'android', label: 'اندروید', platform: 'Android' },
] as const;

function PlatformCards({ items }: { items: ReadonlyArray<{ id: string; label: string; platform: string }> }) {
  return (
    <ul className='mt-4 grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3'>
      {items.map(({ id, label, platform }) => (
        <li key={id} id={id} className='min-w-0 scroll-mt-24 rounded-xl border border-border bg-white p-4'>
          <h3 className='font-semibold text-text-primary'>
            {label}{' '}
            <bdi lang='en' className='text-sm font-normal text-text-secondary'>
              ({platform})
            </bdi>
          </h3>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>لینک نصب هم‌بافت هنوز در این سایت منتشر نشده است.</p>
        </li>
      ))}
    </ul>
  );
}

export default function HambaftDownloadPage() {
  return (
    <div
      lang='fa'
      dir='rtl'
      data-testid='hambaft-download'
      className='mx-auto w-full max-w-[1160px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema('/download', title, description)} />
      <header className='rounded-2xl border border-border bg-white p-5 sm:p-9'>
        <h1 className='text-style-h1 font-bold text-text-primary'>نسخه‌های هم‌بافت</h1>
        <p className='mt-4 max-w-[620px] text-base leading-8 text-text-secondary'>
          برای کار در مرورگر به نصب نیاز ندارید. وضعیت نسخه‌های نصبی دسکتاپ و موبایل را در همین صفحه می‌بینید.
        </p>
        {hambaftWorkspaceUrl ? (
          <Link
            data-testid='hambaft-download-web'
            href={hambaftWorkspaceAction.href}
            className='mt-5 inline-flex rounded-lg bg-night-blue px-4 py-2.5 text-sm font-medium text-white hover:bg-night-blue/90 focus-visible:outline focus-visible:outline-2'
          >
            {hambaftWorkspaceAction.label}
          </Link>
        ) : (
          <p data-testid='hambaft-download-web-unavailable' className='mt-5 text-sm text-text-secondary'>
            لینک مستقیم ورود به نسخهٔ وب هم‌بافت هنوز در این سایت فعال نشده است.
          </p>
        )}
        {shareableWorkspace && <CopyHambaftWorkspaceLink address={shareableWorkspace} />}
        <div data-testid='hambaft-download-upstream' className='mt-4 text-sm text-text-secondary'>
          اگر نسخهٔ اصلی AppFlowy را می‌خواهید، به صفحهٔ رسمی دانلود آن بروید.{' '}
          <a href='https://appflowy.com/download' className='font-medium underline underline-offset-4'>
            صفحهٔ رسمی دانلود AppFlowy
          </a>
        </div>
        {!hambaftWorkspaceUrl && (
          <Link
            href='/starter-kits'
            data-testid='hambaft-download-starter'
            className='min-h-10 mt-3 inline-flex items-center rounded text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
          >
            تا آماده‌شدن نسخه‌ها، قالب‌های رایگان را ببینید
          </Link>
        )}
      </header>

      <nav aria-label='نسخه‌های قابل بررسی' className='mt-6 flex flex-wrap gap-2 text-sm'>
        <Link href='/updates' className='rounded-lg border border-border px-3 py-2 underline-offset-4 hover:underline'>
          دیدن تازه‌های هم‌بافت
        </Link>
        <Link
          href='#which-version'
          className='rounded-lg border border-border px-3 py-2 underline-offset-4 hover:underline'
        >
          فرق وب و نسخهٔ نصبی
        </Link>
        <Link href='#across' className='rounded-lg border border-border px-3 py-2 underline-offset-4 hover:underline'>
          رفتن به نسخه‌های دسکتاپ
        </Link>
        <Link
          href='#ios-and-android'
          className='rounded-lg border border-border px-3 py-2 underline-offset-4 hover:underline'
        >
          رفتن به نسخه‌های موبایل
        </Link>
      </nav>

      <section
        id='which-version'
        aria-labelledby='hambaft-which-version-title'
        data-testid='hambaft-download-version-guide'
        className='mt-8 scroll-mt-24 rounded-xl border border-border bg-white p-4 sm:p-5'
      >
        <h2 id='hambaft-which-version-title' className='font-semibold text-text-primary'>
          برای کار با زیرجدول پروژه کدام نسخه؟
        </h2>
        <dl className='mt-3 grid gap-3 text-sm leading-7 text-text-secondary sm:grid-cols-2'>
          <div className='min-w-0'>
            <dt className='font-semibold text-text-primary'>وب: ثبت و بررسی هزینه‌ها</dt>
            <dd>
              در نسخهٔ وبِ دارای زیرجدول می‌توانید هزینه‌ای را به پروژه پیوند دهید، ستون‌های نمایان را ببینید و ردیف‌های
              بارگیری‌شده را فیلتر یا مرتب کنید. اگر ویرایش داخل زیرجدول در نسخهٔ شما فعال است و هر دو جدول اجازهٔ ویرایش
              می‌دهند، مبلغ را همان‌جا تغییر دهید. اگر در نسخهٔ شما ویرایش مستقیم نیست ولی دسترسی ویرایش دارید، ردیف
              هزینه را باز کنید.
            </dd>
          </div>
          <div className='min-w-0'>
            <dt className='font-semibold text-text-primary'>نسخهٔ نصبی: پیش‌نمایش عنوان‌ها</dt>
            <dd>
              در نسخهٔ در حال توسعه، پیش‌نمایش زیرجدول فعلاً برای دیدن و جست‌وجوی عنوان ردیف‌های مرتبط است. ویرایش
              سلول‌ها از همین پیش‌نمایش و فایل نصب عمومی هنوز در دسترس نیستند.
            </dd>
          </div>
        </dl>
        <Link
          href='/use-cases/project-management#project-subtables'
          className='min-h-11 mt-3 inline-flex items-center rounded text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
        >
          خواندن راهنمای زیرجدول هزینه‌ها
        </Link>
      </section>

      <section id='across' aria-labelledby='hambaft-desktop-title' className='mt-8 scroll-mt-24'>
        <h2 id='hambaft-desktop-title' className='text-style-h4 font-bold text-text-primary'>
          نسخه‌های دسکتاپ
        </h2>
        <PlatformCards items={desktop} />
      </section>

      <section id='ios-and-android' aria-labelledby='hambaft-mobile-title' className='mt-8 scroll-mt-24'>
        <h2 id='hambaft-mobile-title' className='text-style-h4 font-bold text-text-primary'>
          نسخه‌های موبایل
        </h2>
        <PlatformCards items={mobile} />
      </section>
    </div>
  );
}
