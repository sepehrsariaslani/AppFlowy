import Link from 'next/link';

import HambaftBreadcrumbs from '@/components/layout/hambaft-breadcrumbs';
import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';

const path = '/updates';
const title = 'تازه‌های هم‌بافت | Hambaft';
const description = 'تغییرهای تازهٔ نسخهٔ وب، نسخهٔ نصبی و سایت هم‌بافت را یک‌جا ببینید و از وضعیت انتشارشان باخبر شوید.';
const entries = [
  {
    surface: 'برنامهٔ وب',
    title: 'کار را از خود فهرست به پروژه وصل کنید',
    detail: 'در ستون رابطهٔ یک‌طرفه‌ای که از قبل تنظیم شده، می‌توانید از همان ردیف یک پروژهٔ موجود را وصل یا جدا کنید.',
  },
  {
    surface: 'برنامهٔ وب',
    title: 'پیش از قبول پیشنهاد هوش مصنوعی متن اولیه را مرور کنید',
    detail: 'در ویرایش متن انتخاب‌شده، نمایش متن اولیه برای مقایسه مدل را دوباره اجرا نمی‌کند و چیزی را در سند عوض نمی‌کند.',
  },
  {
    surface: 'نسخهٔ نصبی',
    title: 'وابستگی تایم‌لاین را با اسم هر دو کار پیدا کنید',
    detail: 'اگر یک واژه در عنوان پیش‌نیاز و واژهٔ دیگر در عنوان کار بعدی باشد، جست‌وجو همان پیوند را پیدا می‌کند.',
  },
  {
    surface: 'سایت هم‌بافت',
    title: 'با نمونهٔ فارسی، پیگیری مشتری را تمرین کنید',
    detail: 'راهنمای پیگیری مشتری نمونهٔ آماده و فایل قابل دریافت دارد تا از یک جدول خالی شروع نکنید.',
  },
] as const;

export const metadata = hambaftPageMetadata(path, title, description);

export default function HambaftUpdatesPage() {
  return (
    <div lang='fa' dir='rtl' data-testid='hambaft-updates'
      className='mx-auto w-full max-w-[1040px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, description)} />
      <HambaftBreadcrumbs current='تازه‌ها' />
      <header className='max-w-[700px]'>
        <h1 className='text-style-h1 font-bold text-text-primary'>تازه‌های هم‌بافت</h1>
        <p className='mt-3 text-base leading-8 text-text-secondary'>
          این صفحه تغییرهایی را نشان می‌دهد که در کد هم‌بافت ثبت و آزمایش شده‌اند. ثبت در کد به معنی فعال‌شدن در نسخهٔ آنلاین یا آماده‌بودن فایل نصب نیست.
        </p>
      </header>
      <section aria-labelledby='hambaft-updates-date' className='mt-8'>
        <h2 id='hambaft-updates-date' className='text-style-h4 font-bold text-text-primary'>
          <time dateTime='2026-12-06'>۱۵ آذر ۱۴۰۵</time>
        </h2>
        <ul className='mt-4 grid min-w-0 gap-3'>
          {entries.map((entry) => (
            <li key={entry.title} className='min-w-0 rounded-xl border border-border bg-white p-4 sm:p-6'>
              <p className='text-xs font-medium text-text-secondary'>{entry.surface}</p>
              <h3 className='mt-2 text-base font-bold text-text-primary'>{entry.title}</h3>
              <p className='mt-2 text-sm leading-7 text-text-secondary'>{entry.detail}</p>
            </li>
          ))}
        </ul>
      </section>
      <aside className='mt-6 rounded-xl border border-border bg-gray-50 p-4 sm:p-5'>
        <h2 className='font-semibold text-text-primary'>کدام نسخه قابل دریافت است؟</h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          برای وضعیت نسخهٔ آنلاین یا لینک نصب، صفحهٔ نسخه‌ها را ببینید. خبرهای پروژهٔ اصلی AppFlowy جداگانه در دسترس‌اند.
        </p>
        <div className='mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm'>
          <Link href='/download' className='font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>وضعیت نسخه‌های هم‌بافت</Link>
          <Link href='/what-is-new' className='font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>تازه‌های AppFlowy</Link>
        </div>
      </aside>
    </div>
  );
}
