import Link from 'next/link';

import HambaftBreadcrumbs from '@/components/layout/hambaft-breadcrumbs';
import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';

import UpdateList, { type UpdateEntry } from './update-list';

const path = '/updates';
const title = 'تازه‌های هم‌بافت | Hambaft';
const description =
  'تغییرهای تازهٔ نسخهٔ وب، نسخهٔ نصبی و سایت هم‌بافت را یک‌جا ببینید و از وضعیت انتشارشان باخبر شوید.';
const entries: UpdateEntry[] = [
  {
    surface: 'web',
    title: 'رکورد بدون تاریخ را از همان تقویم باز کنید',
    detail:
      'در نسخه‌ای که فهرست بدون تاریخ را دارد، کنار نام رکورد دکمهٔ بازکردن با صفحه‌کلید هم کار می‌کند. بازکردن رکورد تاریخش را تغییر نمی‌دهد. این رفتار در کد آزمایش شده؛ فعال‌بودن آن در نسخهٔ آنلاین تأیید نشده است.',
    link: { href: '/help#calendar-no-date', label: 'راهنمای رکورد بدون تاریخ' },
  },
  {
    surface: 'web',
    title: 'نخستین خلاصهٔ جلسه را پیش از ذخیره ببینید',
    detail:
      'وقتی جلسه متن یا یادداشت دارد، می‌توانید در نسخه‌ای که این گزینه را دارد پیش‌نویس خلاصه را مرور کنید. تا ذخیره را تأیید نکنید سند تغییر نمی‌کند. این مورد در کد آزمایش شده؛ فعال‌بودن آن در نسخهٔ آنلاین تأیید نشده است.',
    link: { href: '/use-cases/meeting-follow-up#meeting-first-summary', label: 'راهنمای پیش‌نمایش نخستین خلاصه' },
  },
  {
    surface: 'website',
    title: 'امکانات هم‌بافت را در یک صفحه مرور کنید',
    detail:
      'برای مستندات، پروژه‌ها، دیتابیس‌ها، تقویم، جست‌وجو، فرم‌های داخلی و ابزارهای هوش مصنوعی صفحهٔ معرفی جداگانه اضافه شده است؛ دامنه و وضعیت هر قابلیت در صفحهٔ خودش روشن می‌شود.',
    link: { href: '/product', label: 'دیدن مرکز امکانات هم‌بافت' },
  },
  {
    surface: 'website',
    title: 'جست‌وجوی عنوان فارسی و عربی را بهتر بشناسید',
    detail:
      'جست‌وجوی عنوان صفحه، شکل‌های رایج حروف و رقم‌های فارسی و عربی را برای پیدا کردن نتیجه‌های نزدیک‌تر یکسان می‌کند؛ جست‌وجوی متن کامل در این معرفی ادعا نمی‌شود.',
    link: { href: '/product/search', label: 'آشنایی با جست‌وجوی هم‌بافت' },
  },
  {
    surface: 'web',
    title: 'دورهٔ فعال، دورهٔ بعد و بک‌لاگ را کنار هم مرور کنید',
    detail:
      'در «برنامه‌ریزی اسپرینت»، آخرین دورهٔ بسته و کارهای قابل‌مشاهدهٔ هر دوره را مرور کنید. در نتیجهٔ دورهٔ بسته، ناتمام از ثبت‌نشده جداست. موعد یا عضویت کارها عوض نمی‌شود.',
    link: { href: '/use-cases/project-management#project-sprint-planning', label: 'راهنمای برنامه‌ریزی اسپرینت' },
  },
  {
    surface: 'web',
    title: 'زیرجدول هزینه‌ها را بدون تمپلیت به پروژه وصل کنید',
    detail:
      'در اپ وب جدول هزینه‌ها را یک‌بار به پروژه‌ها وصل کنید. سپس ردیف‌های بارگیری‌شدهٔ هر پروژه را در همان صفحه بر اساس مبلغ، مرحله یا تاریخ بررسی کنید. فیلتر موعد با «از تاریخ»، «تا تاریخ» یا هر دو کار می‌کند.',
    link: { href: '/use-cases/project-management#project-subtables', label: 'راهنمای زیرجدول پروژه' },
  },
  {
    surface: 'web',
    title: 'در متن همان جلسه جست‌وجو کنید',
    detail:
      'در تب متن جلسه، بخش موردنظر را با برچسب گوینده یا بازهٔ زمانی پیدا کنید. برای فیلتر زمان، «از زمان»، «تا زمان» یا هر دو کافی است. فیلتر مدل را دوباره اجرا نمی‌کند.',
    link: { href: '/use-cases/meeting-follow-up#meeting-transcript-time', label: 'راهنمای پیدا کردن حرف‌های جلسه' },
  },
  {
    surface: 'console',
    title: 'جزئیات ورود یکپارچه به فارسی خوانده می‌شود',
    detail: 'فهرست و فرم فارسی و راست‌چین‌اند. نشانی‌ها، شناسه‌ها و متن فنی جهت خواندن خودشان را حفظ می‌کنند.',
  },
  {
    surface: 'web',
    title: 'کار را از خود فهرست به پروژه وصل کنید',
    detail: 'در ستون رابطهٔ یک‌طرفه‌ای که از قبل تنظیم شده، می‌توانید از همان ردیف یک پروژهٔ موجود را وصل یا جدا کنید.',
  },
  {
    surface: 'web',
    title: 'پیش از قبول پیشنهاد هوش مصنوعی متن اولیه را مرور کنید',
    detail:
      'در ویرایش متن انتخاب‌شده، نمایش متن اولیه برای مقایسه مدل را دوباره اجرا نمی‌کند و چیزی را در سند عوض نمی‌کند.',
  },
  {
    surface: 'installed',
    title: 'در نسخهٔ نصبی نتیجه‌های زیرجدول را بشمارید',
    detail:
      'پیش‌نمایش زیرجدول تعداد عنوان‌های نمایش‌داده‌شده از ردیف‌های بارگیری‌شده را می‌گوید. پاک‌کردن جست‌وجو ترتیب نمایش یا پیوندها را عوض نمی‌کند. این هنوز پیش‌نمایش فقط‌خواندنی است، نه فایل نصب منتشرشده.',
  },
  {
    surface: 'installed',
    title: 'وابستگی تایم‌لاین را با اسم هر دو کار پیدا کنید',
    detail: 'اگر یک واژه در عنوان پیش‌نیاز و واژهٔ دیگر در عنوان کار بعدی باشد، جست‌وجو همان پیوند را پیدا می‌کند.',
  },
  {
    surface: 'website',
    title: 'با نمونهٔ فارسی، پیگیری مشتری را تمرین کنید',
    detail: 'راهنمای پیگیری مشتری نمونهٔ آماده و فایل قابل دریافت دارد تا از یک جدول خالی شروع نکنید.',
  },
];

export const metadata = hambaftPageMetadata(path, title, description);

export default function HambaftUpdatesPage() {
  return (
    <div
      lang='fa'
      dir='rtl'
      data-testid='hambaft-updates'
      className='mx-auto w-full max-w-[1040px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, description)} />
      <HambaftBreadcrumbs current='تازه‌ها' />
      <header className='max-w-[700px]'>
        <h1 className='text-style-h1 font-bold text-text-primary'>تازه‌های هم‌بافت</h1>
        <p className='mt-3 text-base leading-8 text-text-secondary'>
          این صفحه تغییرهایی را نشان می‌دهد که در کد هم‌بافت ثبت و آزمایش شده‌اند. ثبت در کد به معنی فعال‌شدن در نسخهٔ
          آنلاین یا آماده‌بودن فایل نصب نیست.
        </p>
      </header>
      <section aria-labelledby='hambaft-updates-date' className='mt-8'>
        <h2 id='hambaft-updates-date' className='text-style-h4 font-bold text-text-primary'>
          <time dateTime='2026-12-06'>۱۵ آذر</time> تا <time dateTime='2026-12-14'>۲۳ آذر ۱۴۰۵</time>
        </h2>
        <UpdateList entries={entries} />
      </section>
      <aside className='mt-6 rounded-xl border border-border bg-gray-50 p-4 sm:p-5'>
        <h2 className='font-semibold text-text-primary'>کدام نسخه قابل دریافت است؟</h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          برای وضعیت نسخهٔ آنلاین یا لینک نصب، صفحهٔ نسخه‌ها را ببینید.
        </p>
        <div className='mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm'>
          <Link
            href='/download'
            className='font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
          >
            وضعیت نسخه‌های هم‌بافت
          </Link>
          <Link
            href='/what-is-new'
            className='font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
          >
            تازه‌های AppFlowy
          </Link>
        </div>
      </aside>
    </div>
  );
}
