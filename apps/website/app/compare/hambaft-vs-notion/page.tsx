import Link from 'next/link';

import MigrationPilotChecklist from './migration-pilot-checklist';

import HambaftBreadcrumbs from '@/components/layout/hambaft-breadcrumbs';
import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';
import { hambaftWorkspaceAction, hambaftWorkspaceUrl } from '@/lib/web-application';

const path = '/compare/hambaft-vs-notion';
const title = 'هم‌بافت یا Notion برای مدیریت پروژه؟ | Hambaft';
const description = 'مقایسهٔ کاربردی هم‌بافت و Notion برای برد پروژه، موعدهای تیم و شروع با فایل CSV.';
const linkClass = 'inline-flex rounded text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2';

const migrationSteps = [
  {
    id: 'sample',
    title: 'با چند ردیف غیرحساس شروع کنید',
    text: 'از یک دیتابیس کوچک خروجی Markdown و CSV بگیرید. فایل اصلی را نگه دارید و صرفاً یک کپی نمونه را برای آزمون وارد کنید.',
  },
  {
    id: 'compare',
    title: 'ردیف‌ها و ستون‌ها را مقایسه کنید',
    text: 'تعداد ردیف‌ها، چند عنوان فارسی، وضعیت‌ها و تاریخ‌ها را در دو طرف ببینید. اگر کارتان موعد دقیق دارد، ساعت و منطقهٔ زمانی را هم روی همان چند ردیف بررسی کنید.',
  },
  {
    id: 'rebuild',
    title: 'رفتارهای خارج از CSV را جداگانه امتحان کنید',
    text: 'یک رابطه، فرمول یا نمای مهم را در فضای آزمایشی بازسازی و نتیجه را مقایسه کنید. فایل CSV جای انتقال دسترسی‌ها، تاریخچه و فایل‌های پیوست نیست.',
  },
  {
    id: 'trial',
    title: 'قبل از جابه‌جایی کل تیم، یک کار واقعی را تمام کنید',
    text: 'یک نفر مسئول و موعد را تغییر دهد و نفر بعدی کار را از نمای پروژه پیدا کند. تا وقتی این مسیر درست کار نمی‌کند، فضای قبلی را کنار نگذارید.',
  },
] as const;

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
    key: 'related-costs',
    topic: 'هزینه‌ها کنار پروژه',
    hambaft: 'در نسخهٔ وبِ دارای زیرجدول، یک بار جدول هزینه‌ها را به پروژه‌ها وصل کنید تا هر پروژه ردیف‌های مرتبط خودش را نشان دهد. جمع زیرجدول فقط برای ردیف‌های نمایش‌داده‌شده است و CSV به‌تنهایی پیوند ایجاد نمی‌کند.',
    notion: 'با Relation ردیف‌های پروژه و هزینه را به هم وصل کنید. با Rollup می‌توانید مقادیر ردیف‌های مرتبط را جمع‌بندی کنید.',
    source: 'https://www.notion.com/help/relations-and-rollups',
    label: 'مستند رابطه و Rollup در Notion',
  },
  {
    key: 'ai-row-review',
    topic: 'خلاصه و ترجمهٔ یک ردیف',
    hambaft: 'در اپ وبِ دارای خلاصه یا ترجمه، می‌توانید برای یک اجرا ستون‌های ورودی همان ردیف را انتخاب کنید و پاسخ را پیش از ذخیره ببینید. این مسیر دستی است و معادل پرکردن خودکار گروهی یا زمان‌بندی‌شده نیست.',
    notion: 'Basic Autofill برای کارهای ساده مثل خلاصه و ترجمه از محتوای همان ردیف یا صفحه استفاده می‌کند. Custom Agent Autofill در صورت فعال بودن تنظیمات می‌تواند در فضای کاری یا وب هم جست‌وجو کند.',
    source: 'https://www.notion.com/help/autofill',
    label: 'مستند رسمی پرکردن فیلد با هوش مصنوعی Notion',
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
      <HambaftBreadcrumbs current='مقایسهٔ هم‌بافت و Notion' />
      <header className='mb-8 max-w-[720px]'>
        <h1 className='text-style-h1 font-bold text-text-primary'>
          هم‌بافت یا <bdi lang='en'>Notion</bdi> برای مدیریت پروژه؟
        </h1>
        <p className='mt-4 text-base leading-8 text-text-secondary'>
          مقایسه را با کارهای واقعی شروع کنید: دیدن وضعیت پروژه، بررسی موعدها، ثبت هزینه و آوردن جدول کارهای فعلی. این راهنما قول برابری همهٔ قابلیت‌ها یا انتقال کامل فضای کار نمی‌دهد.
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
                <dd className='mt-2 text-sm leading-7 text-text-secondary'>
                  {hambaft}
                  {key === 'ai-row-review' && (
                    <div className='mt-2'><Link className={linkClass} href='/help#ai-row-review'>
                      راهنمای مرور خلاصه و ترجمه در هم‌بافت
                    </Link></div>
                  )}
                  {key === 'related-costs' && (
                    <div className='mt-2'><Link className={linkClass} href='/use-cases/project-management#project-subtables'>
                      راهنمای زیرجدول هزینه‌ها در هم‌بافت
                    </Link></div>
                  )}
                </dd>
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
          <a className={linkClass} href='#csv-migration-pilot'>چک‌لیست آزمون انتقال</a>
          {hambaftWorkspaceUrl && <Link className={linkClass} data-testid='comparison-workspace' href={hambaftWorkspaceAction.href}>
            {hambaftWorkspaceAction.label}
          </Link>}
        </div>
      </section>

      <section id='csv-migration-pilot' data-testid='hambaft-csv-migration-pilot'
        aria-labelledby='csv-migration-pilot-title' className='mt-8 scroll-mt-28 rounded-2xl border border-border bg-white p-5 sm:p-7'
      >
        <h2 id='csv-migration-pilot-title' className='text-style-h4 font-bold text-text-primary'>
          چک‌لیست آزمون انتقال یک دیتابیس
        </h2>
        <p className='mt-3 max-w-[720px] text-sm leading-7 text-text-secondary'>
          این چک‌لیست برای یک انتقال آزمایشی است؛ این صفحه فایل شما را دریافت نمی‌کند و ابزار انتقال کامل فضای کار نیست.
        </p>
        <MigrationPilotChecklist steps={migrationSteps} />
        <div className='mt-5 flex flex-wrap gap-x-5 gap-y-2'>
          <a className={linkClass} href='https://www.notion.com/help/export-your-content'>مستند رسمی خروجی گرفتن از Notion</a>
          <Link className={linkClass} href='/starter-kits#hambaft-starter-import'>راهنمای وارد کردن جدول در هم‌بافت</Link>
        </div>
      </section>

      <p className='mt-6 text-sm leading-7 text-text-secondary'>
        <Link className={linkClass} href='/compare/notion-vs-appflowy'>مقایسهٔ جداگانهٔ AppFlowy و Notion</Link>
        {' '}دربارهٔ محصول بالادست است، نه امکانات یا تعرفه‌های هم‌بافت.
      </p>
    </div>
  );
}
