import Link from 'next/link';

import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';
import { hambaftWorkspaceAction, hambaftWorkspaceUrl } from '@/lib/web-application';

const path = '/compare/hambaft-vs-notion';
const title = 'هم‌بافت یا Notion برای مدیریت پروژه؟ | Hambaft';
const description = 'مقایسهٔ کاربردی هم‌بافت و Notion برای برد پروژه، موعدهای تیم و شروع با فایل CSV.';
const linkClass = 'inline-flex rounded text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2';

const comparisons = [
  {
    key: 'board',
    topic: 'کارهای تیم در یک برد',
    hambaft: 'یک جدول پروژه بسازید و همان ردیف‌ها را در نمای برد بر اساس وضعیت ببینید. زیرتسک‌ها و وابستگی‌ها در نماهای پشتیبانی‌شده در دسترس‌اند.',
    notion: 'همان دیتابیس را در نمای جدول یا برد ببینید و برای هر نما فیلتر و مرتب‌سازی تنظیم کنید.',
    source: 'https://www.notion.com/help/views-filters-and-sorts',
    label: 'مستند نماهای دیتابیس Notion',
  },
  {
    key: 'schedule',
    topic: 'موعدها و وابستگی‌ها',
    hambaft: 'در تقویم وب با زبان فارسی، برچسب‌های روز و ماه در نماهای پشتیبانی‌شده جلالی‌اند. تایم‌لاین وب هم تداخل بعضی از زمان‌بندی‌های وابسته را نشان می‌دهد.',
    notion: 'وابستگی‌ها را تعریف کنید و مشخص کنید با تغییر موعد یک کار، تاریخ کارهای وابسته چه وقت جابه‌جا شود.',
    source: 'https://www.notion.com/help/tasks-and-dependencies',
    label: 'مستند زیرتسک و وابستگی Notion',
  },
  {
    key: 'csv',
    topic: 'شروع با اطلاعات موجود',
    hambaft: 'با یکی از جدول‌های نمونهٔ CSV شروع کنید. وارد کردن جدول در نسخهٔ وبِ پشتیبانی‌شده ممکن است؛ فایل CSV به‌تنهایی نما، اتوماسیون و همهٔ تنظیمات یک فضای کار را منتقل نمی‌کند.',
    notion: 'CSV را می‌توان به یک دیتابیس وارد کرد. طبق راهنمای Notion، فایل CSV یک دیتابیس تازه را همراه فرمول، رول‌آپ یا رابطه ایجاد نمی‌کند.',
    source: 'https://www.notion.com/help/import-data-into-notion#csv',
    label: 'مستند وارد کردن CSV در Notion',
  },
] as const;

export const metadata = hambaftPageMetadata(path, title, description);

export default function CompareHambaftWithNotionPage() {
  return (
    <div lang='fa' dir='rtl' data-testid='hambaft-notion-comparison'
      className='mx-auto w-full max-w-[1080px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, description)} />
      <header className='mb-8 max-w-[720px]'>
        <h1 className='text-style-h1 font-bold text-text-primary'>
          هم‌بافت یا <bdi lang='en'>Notion</bdi> برای مدیریت پروژه؟
        </h1>
        <p className='mt-4 text-base leading-8 text-text-secondary'>
          مقایسه را با سه کار واقعی شروع کنید: دیدن وضعیت پروژه، بررسی موعدها و آوردن جدول کارهای فعلی. این راهنما قول برابری همهٔ قابلیت‌ها یا انتقال کامل فضای کار نمی‌دهد.
        </p>
      </header>

      <div className='grid min-w-0 gap-4'>
        {comparisons.map(({ key, topic, hambaft, notion, source, label }) => (
          <section aria-labelledby={`comparison-${key}`} data-testid={`comparison-${key}`} key={key}
            className='min-w-0 rounded-2xl border border-border bg-white p-5 sm:p-7'
          >
            <h2 id={`comparison-${key}`} className='text-style-h4 font-bold text-text-primary'>{topic}</h2>
            <dl className='mt-4 grid min-w-0 gap-5 md:grid-cols-2'>
              <div className='min-w-0 rounded-xl bg-gray-50 p-4'>
                <dt className='font-semibold text-text-primary'>هم‌بافت</dt>
                <dd className='mt-2 text-sm leading-7 text-text-secondary'>{hambaft}</dd>
              </div>
              <div className='min-w-0 rounded-xl border border-border p-4'>
                <dt className='font-semibold text-text-primary'><bdi lang='en'>Notion</bdi></dt>
                <dd className='mt-2 text-sm leading-7 text-text-secondary'>
                  {notion}
                  <div className='mt-2'><a className={linkClass} href={source}>{label}</a></div>
                </dd>
              </div>
            </dl>
          </section>
        ))}
      </div>

      <section aria-labelledby='comparison-trial' className='mt-8 rounded-2xl border border-border bg-gray-50 p-5 sm:p-7'>
        <h2 id='comparison-trial' className='text-style-h4 font-bold text-text-primary'>پیش از جابه‌جایی، یک پروژه را امتحان کنید</h2>
        <p className='mt-3 text-sm leading-7 text-text-secondary'>
          با سه کار نمونه، فیلتر برد و موعدها را در نسخه‌ای که قرار است استفاده کنید بررسی کنید. اگر الان به فرمول‌ها، اتوماسیون یا اتصال‌های خاصی متکی هستید، همان‌ها را هم جداگانه تست کنید. فضای کاری فعلی را نگه دارید تا انتقال را بررسی کرده باشید.
        </p>
        <div className='mt-4 flex flex-wrap gap-x-5 gap-y-2'>
          <Link className={linkClass} href='/starter-kits'>دریافت جدول نمونه</Link>
          <Link className={linkClass} href='/help'>راهنمای شروع</Link>
          {hambaftWorkspaceUrl && <Link className={linkClass} data-testid='comparison-workspace' href={hambaftWorkspaceAction.href}>
            {hambaftWorkspaceAction.label}
          </Link>}
        </div>
      </section>

      <p className='mt-6 text-sm leading-7 text-text-secondary'>
        <Link className={linkClass} href='/compare/notion-vs-appflowy'>مقایسهٔ جداگانهٔ AppFlowy و Notion</Link>
        {' '}دربارهٔ محصول بالادست است، نه امکانات یا تعرفه‌های هم‌بافت.
      </p>
    </div>
  );
}
