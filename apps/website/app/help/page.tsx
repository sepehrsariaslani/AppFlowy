import Link from 'next/link';

import HelpTopicSearch from './help-topic-search';

import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';
import { hambaftWorkspaceAction, hambaftWorkspaceUrl } from '@/lib/web-application';

const title = 'راهنمای هم‌بافت | Hambaft';
const description = 'راهنمای فارسی ورود به هم‌بافت، شروع اولین پروژه، وارد کردن قالب، نصب و تعرفه‌ها.';
const topics = [
  { id: 'login', label: 'ورود و دسترسی', terms: 'حساب دعوت فضای کاری کاربری لاگین رمز' },
  { id: 'first-project', label: 'اولین پروژه', terms: 'مدیریت پروژه کار تسک مسئول موعد وضعیت برد کانبان اسپرینت فیلتر بازنشانی جست‌وجوی نام شمارش نتیجه کارت زیرگروه شمار کارت گالری فهرست تودرتو زیرتسک' },
  { id: 'project-costs', label: 'زیرجدول هزینه‌های پروژه', terms: 'پروژه بودجه فاکتور مبلغ پرداخت ردیف پیوند جمع رابطه' },
  { id: 'calendar-no-date', label: 'رکورد بدون تاریخ در تقویم', terms: 'تقويم تسک تاریخ‌ندار برنامه‌ریزی نشده موعد صفحه‌کلید tab enter' },
  { id: 'relation-title-search', label: 'جست‌وجوی عنوان در انتخاب‌گر ارتباط', terms: 'جست‌وجوی ارتباط ردیف مرتبط عنوان فارسی عربی ی ک ارقام دیتابیس رابطه' },
  { id: 'form-test-answers', label: 'آزمایش فرم بدون ثبت پاسخ', terms: 'فرم پیش‌نمایش پاسخ آزمایشی پاک‌کردن اعتبارسنجی دیتابیس' },
  { id: 'ai-row-review', label: 'خلاصه و ترجمهٔ ردیف', terms: 'هوش مصنوعی ستون انتخاب پیش‌نمایش جدول ترجمه کپی زبان مقصد' },
  { id: 'meeting-follow-up', label: 'پیگیری جلسه', terms: 'اقدام چک‌لیست چکلیست مارک‌داون مارکداون markdown متن جلسه رونوشت ترنسکریپت transcript زمان تصمیم منبع منابع ارجاع بند یادداشت بازگشت اقدام کپی تصمیم بازگشت تصمیم نخستین خلاصه اولین خلاصه پیش‌نمایش پیش‌نویس خلاصه جلسه' },
  { id: 'invoice-sample', label: 'نمونهٔ فاکتور فروش و اقلام', terms: 'فاکتور صورتحساب صورت حساب ردیف اقلام کالا فروش شماره فایل دو جدول' },
  { id: 'starter-csv', label: 'وارد کردن قالب', terms: 'csv utf-8 واردکردن انتقال مهاجرت نوشن notion فایل دانلود نمونه' },
  { id: 'availability', label: 'نصب و تعرفه‌ها', terms: 'نسخه دانلود قیمت خرید اشتراک ویندوز مک لینوکس اندروید iOS' },
  { id: 'site-display', label: 'مشکل نمایش عکس یا فونت', terms: 'تصویر لود بارگذاری عکس فونت قلم پیدا ظاهر سفید خراب مرورگر' },
  { id: 'support', label: 'راهنمای رفع مشکل', terms: 'پشتیبانی تماس خطا باگ گزارش مرورگر' },
] as const;
const actionClass = 'inline-flex rounded text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2';
const sectionClass = 'scroll-mt-28 rounded-2xl border border-border bg-white p-5 text-sm leading-7 text-text-secondary focus-visible:outline focus-visible:outline-2 sm:p-7';
const headingClass = 'text-style-h4 font-bold text-text-primary';

export const metadata = hambaftPageMetadata('/help', title, description);

export default function HambaftHelpPage() {
  return (
    <div lang='fa' dir='rtl' data-testid='hambaft-help'
      className='mx-auto w-full max-w-[960px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema('/help', title, description)} />
      <header className='mb-7 max-w-[680px]'>
        <h1 className='text-style-h1 font-bold text-text-primary'>راهنمای هم‌بافت</h1>
        <p className='mt-4 text-base leading-8 text-text-secondary'>
          از باز کردن فضای کار تا ساخت اولین جدول پروژه، مسیر هر کار را اینجا پیدا کنید.
        </p>
      </header>
      <HelpTopicSearch topics={topics} />
      <nav className='mb-8' aria-label='موضوع‌های راهنمای هم‌بافت'>
        <ul className='flex flex-wrap gap-2'>
          {topics.map(({ id, label }) => (
            <li key={id}>
              <a href={`#${id}`}
                className='inline-flex rounded-full border border-border px-3 py-1.5 text-sm font-medium text-text-primary hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
              >{label}</a>
            </li>
          ))}
        </ul>
      </nav>
      <div className='grid min-w-0 gap-4'>
        <section id='login' aria-labelledby='help-login-title' tabIndex={-1} className={sectionClass}>
          <h2 id='help-login-title' className={headingClass}>ورود و دسترسی</h2>
          {hambaftWorkspaceUrl ? (
            <p className='mt-3'>
              نسخهٔ وب را از همین صفحه باز کنید. اگر برای فضای کاری سازمانی دعوت شده‌اید، از همان حسابی استفاده کنید که دعوت برایش فرستاده شده.
            </p>
          ) : (
            <p data-testid='hambaft-help-login-unavailable' className='mt-3'>
              نشانی مستقیم ورود به هم‌بافت هنوز در این سایت فعال نشده است. این صفحه شما را به سرویس دیگری برای ورود نمی‌فرستد.
            </p>
          )}
          {hambaftWorkspaceUrl && (
            <Link data-testid='hambaft-help-workspace' href={hambaftWorkspaceAction.href} className={`mt-3 ${actionClass}`}>
              {hambaftWorkspaceAction.label}
            </Link>
          )}
          <p className='mt-3'>اگر فضای کار باز می‌شود ولی صفحه‌ای را نمی‌بینید، از صاحب همان صفحه بخواهید دسترسی حساب شما را بررسی کند.</p>
        </section>

        <section id='first-project' aria-labelledby='help-project-title' tabIndex={-1} className={sectionClass}>
          <h2 id='help-project-title' className={headingClass}>اولین پروژه</h2>
          <ol className='mt-3 list-decimal space-y-2 ps-5'>
            <li>برای هر کار یک ردیف بسازید و نتیجهٔ مورد انتظار را در عنوان بنویسید.</li>
            <li>وضعیت، مسئول و موعد را در ستون‌های جدا بگذارید. برای مرور کارها، نمای برد را بر اساس وضعیت تنظیم کنید.</li>
            <li>بعد از جلسهٔ تیمی، وضعیت همان ردیف‌ها را به‌روز کنید تا جدول و برد از هم جدا نشوند.</li>
          </ol>
          <div className='mt-3 flex flex-wrap gap-x-5 gap-y-2'>
            <Link className={actionClass} href='/use-cases/project-management'>دیدن نمونهٔ مدیریت پروژه</Link>
            <Link className={actionClass} href='/use-cases/project-management#project-list-colors'>راهنمای مشخص‌کردن کارهای باز</Link>
            <Link className={actionClass} href='/use-cases/project-management#project-list-subtasks'>دیدن زیرتسک‌ها در نمای فهرست</Link>
            <Link className={actionClass} href='/use-cases/project-management#project-dependencies'>راهنمای بررسی وابستگی کارها</Link>
            <Link className={actionClass} href='/use-cases/project-management#project-board-subgroups'>خواندن شمار کارت‌های برد</Link>
            <Link className={actionClass} href='/use-cases/project-management#project-sprint-gallery'>مرور اسپرینت در گالری</Link>
            <Link className={actionClass} href='/use-cases/project-management#project-sprint-list-review'>مرور اسپرینت در فهرست</Link>
            <Link className={actionClass} href='/use-cases/project-management#project-current-sprint-status'>پیدا کردن کارهای ناتمام اسپرینت</Link>
            <Link className={actionClass} href='/use-cases/project-management#project-sprint-name-search'>جست‌وجو و شمارش اسپرینت‌ها</Link>
            <Link className={actionClass} href='/use-cases/project-management#project-sprint-review-reset'>بازنشانی مرور تسک‌های اسپرینت</Link>
            <Link className={actionClass} href='/use-cases/project-management#project-backlog-status'>پیدا کردن کارهای ناتمام بک‌لاگ</Link>
            <Link className={actionClass} href='/use-cases/project-management#project-missing-costs'>اگر ردیفی در زیرجدول هزینه‌ها دیده نمی‌شود</Link>
          </div>
        </section>

        <section id='calendar-no-date' aria-labelledby='help-calendar-no-date-title' tabIndex={-1} className={sectionClass}>
          <h2 id='help-calendar-no-date-title' className={headingClass}>رکورد بدون تاریخ در تقویم</h2>
          <p className='mt-3'>در تقویمِ یک دیتابیس، اگر گزینهٔ «بدون تاریخ» را می‌بینید، آن را باز کنید تا رکوردهایی را ببینید که در ستونِ انتخاب‌شده برای تقویم تاریخ ندارند.</p>
          <p className='mt-3'>در نسخهٔ وبی که دکمهٔ باز کردن رکورد دارد، با Tab به دکمهٔ کنار نام رکورد بروید و Enter یا فاصله را بزنید. باز کردن رکورد، هیچ تاریخی به آن اضافه نمی‌کند.</p>
          <Link className={`mt-3 ${actionClass}`} href='/product/calendar'>آشنایی با تقویم دیتابیس</Link>
        </section>

        <section id='relation-title-search' aria-labelledby='help-relation-title-search-title' tabIndex={-1} className={sectionClass}>
          <h2 id='help-relation-title-search-title' className={headingClass}>جست‌وجوی عنوان در انتخاب‌گر ارتباط</h2>
          <p className='mt-3'>در نسخهٔ وبی که جست‌وجوی فارسی انتخاب‌گر ارتباط را دارد، مثلاً «پیگیری کار 12» را بنویسید. عنوانی مثل «پيگيری کار ۱۲» هم پیدا می‌شود، اگر ردیف در انتخاب‌گر بارگیری شده باشد.</p>
          <p className='mt-3'>جست‌وجو عنوان ردیف یا ارتباط آن را تغییر نمی‌دهد. اگر نتیجه‌ای نیست، جدول مقصد و دسترسی به ردیف را بررسی کنید.</p>
          <Link className={`mt-3 ${actionClass}`} href='/product/databases'>آشنایی با دیتابیس‌ها</Link>
        </section>

        <section id='form-test-answers' aria-labelledby='help-form-test-answers-title' tabIndex={-1} className={sectionClass}>
          <h2 id='help-form-test-answers-title' className={headingClass}>آزمایش فرم بدون ثبت پاسخ</h2>
          <p className='mt-3'>در اپ وب، اگر دکمهٔ «پیش‌نمایش» را در سازندهٔ فرم می‌بینید، پاسخ نمونه را وارد کنید و «بررسی پاسخ آزمایشی» را بزنید. نتیجه فقط همان‌جا بررسی می‌شود و در دیتابیس ثبت نمی‌شود.</p>
          <p className='mt-3'>اگر گزینهٔ «پاک کردن پاسخ‌های آزمایشی» را دارید، می‌توانید همان پرسش‌ها را دوباره امتحان کنید، بدون اینکه پیش‌نمایش بسته شود.</p>
          <Link className={`mt-3 ${actionClass}`} href='/product/forms'>آشنایی با فرم‌های دیتابیس</Link>
        </section>

        <section id='project-costs' aria-labelledby='help-project-costs-title' tabIndex={-1} className={sectionClass}>
          <h2 id='help-project-costs-title' className={headingClass}>زیرجدول هزینه‌های پروژه</h2>
          <p className='mt-3'>در نسخهٔ وبی که زیرجدول دارد، یک بار جدول هزینه‌ها را به دیتابیس پروژه‌ها وصل کنید. هزینه‌ای که از زیرجدول همان پروژه می‌سازید به همان پروژه وصل می‌شود.</p>
          <p className='mt-3'>واردکردن فایل نمونه، رابطه نمی‌سازد. اگر جمع از انتظار کمتر بود، فیلترها و ردیف‌های هنوز بارگیری‌نشده را بررسی کنید؛ جمع فقط برای ردیف‌های نمایش‌داده‌شده است.</p>
          <div className='mt-3 flex flex-wrap gap-x-5 gap-y-2'>
            <Link className={actionClass} href='/use-cases/project-management#project-subtables'>راهنمای اتصال جدول هزینه‌ها</Link>
            <Link className={actionClass} href='/starter-kits#starter-project-costs'>فایل نمونهٔ هزینه‌های پروژه</Link>
          </div>
        </section>

        <section id='invoice-sample' aria-labelledby='help-invoice-sample-title' tabIndex={-1} className={sectionClass}>
        <h2 id='help-invoice-sample-title' className={headingClass}>نمونهٔ فاکتور فروش و اقلام</h2>
        <p className='mt-3'>
          فایل فاکتورها و فایل اقلام را جداگانه وارد کنید. شمارهٔ مشترک برای پیدا کردن ردیف‌هاست و خودش ارتباط نمی‌سازد.
          این نمونه برای تمرین است، نه فاکتور رسمی یا سامانهٔ حسابداری.
        </p>
        <Link className={actionClass} href='/use-cases/sales-invoice'>دیدن فایل‌ها و راهنمای فاکتور</Link>
      </section>

      <section id='starter-csv' aria-labelledby='help-csv-title' tabIndex={-1} className={sectionClass}>
          <h2 id='help-csv-title' className={headingClass}>وارد کردن قالب</h2>
          <p className='mt-3'>
            قالب‌های شروع فایل داده‌اند، نه بستهٔ نصب. اگر نسخهٔ وب شما وارد کردن <bdi lang='en'>CSV</bdi> را دارد، با دسترسی ویرایش فایل را وارد کنید تا یک جدول تازه ساخته شود.
          </p>
          <p className='mt-3'>
            اگر همهٔ داده‌ها در یک ستون افتادند یا فارسی به‌هم‌ریخت، قبل از وارد کردن دوباره، جداکنندهٔ ویرگول و قالب <bdi lang='en'>UTF-8</bdi> فایل را بررسی کنید. اگر نوع «موعد» یا «مسئول» درست نیست، نوع ستون را بعد از ورود بررسی کنید.
          </p>
          <div className='mt-3 flex flex-wrap gap-x-5 gap-y-2'>
            <Link className={actionClass} href='/starter-kits#hambaft-starter-import'>دریافت قالب و مراحل وارد کردن</Link>
            <Link className={actionClass} href='/compare/hambaft-vs-notion#csv-migration-pilot'>چک‌لیست آزمون انتقال از Notion</Link>
          </div>
        </section>

        <section id='ai-row-review' aria-labelledby='help-ai-row-title' tabIndex={-1} className={sectionClass} data-testid='hambaft-ai-row-guide'>
          <h2 id='help-ai-row-title' className={headingClass}>خلاصه و ترجمهٔ ردیف</h2>
          <p className='mt-3'>اگر در اپ وب، کنار سلول خلاصه یا ترجمه گزینهٔ «دیدن ستون‌های ورودی» را می‌بینید، می‌توانید با چند ستون مشخص شروع کنید.</p>
          <ol className='mt-2 list-decimal space-y-2 ps-5'>
            <li>«دیدن ستون‌های ورودی» را باز کنید و ستون‌هایی را که لازم ندارید از انتخاب بردارید. فقط باز کردن این پنجره داده‌ای ارسال نمی‌کند.</li>
            <li>«ساخت پیش‌نمایش با ستون‌های انتخاب‌شده» مقدار همان ستون‌های همین ردیف را برای این اجرا می‌فرستد. اطلاعات محرمانه یا ستون غیرضروری را انتخاب نکنید.</li>
            <li>مقدار قبلی و نتیجهٔ پیشنهادی را مقایسه کنید. کپی پیشنهاد سلول را تغییر نمی‌دهد؛ برای جایگزینی مقدار، خودتان «اعمال نتیجه» را بزنید.</li>
          </ol>
          <p className='mt-3'>اگر بالای پنجرهٔ بازبینی ترجمه «زبان مقصد» را می‌بینید، قبل از ساخت پیش‌نمایش آن را چک کنید. اگر زبان ستون عوض شد، پنجره را ببندید و دوباره باز کنید؛ بازبینیِ قبلی با زبان تازه چیزی نمی‌فرستد.</p>
          <p className='mt-3'>اگر می‌خواهید قبل از ذخیره نتیجه را ببینید، از همین پنجره شروع کنید؛ دکمهٔ اجرای مستقیم، مرحلهٔ بازبینی و تأیید این مسیر را ندارد.</p>
          <p className='mt-3'>بستن پیش‌نمایش، پیشنهاد را کنار می‌گذارد و درخواستِ از قبل فرستاده‌شده را لغو نمی‌کند. این راهنما به معنی فعال بودن سرویس هوش مصنوعی در همهٔ فضاهای کاری نیست.</p>
        </section>

        <section id='meeting-follow-up' aria-labelledby='help-meeting-title' tabIndex={-1} className={sectionClass}>
          <h2 id='help-meeting-title' className={headingClass}>پیگیری جلسه</h2>
          <p className='mt-3'>اگر متن و خلاصهٔ جلسه در اپ وب موجودند و ابزارهای مربوط را می‌بینید، می‌توانید حرف‌ها را بر اساس زمان پیدا کنید یا از اقدام‌های نمایش‌داده‌شده چک‌لیست بگیرید. کپی چک‌لیست، تسک یا یادآوری ایجاد نمی‌کند.</p>
          <div className='mt-3 flex flex-wrap gap-x-5 gap-y-2'>
            <Link className={actionClass} href='/use-cases/meeting-follow-up#meeting-first-summary'>پیش‌نمایش نخستین خلاصهٔ جلسه</Link>
            <Link className={actionClass} href='/use-cases/meeting-follow-up#meeting-transcript-time'>پیدا کردن حرف‌های جلسه بر اساس زمان</Link>
            <Link className={actionClass} href='/use-cases/meeting-follow-up#meeting-action-checklist'>کپی چک‌لیست اقدام‌های جلسه</Link>
            <Link className={actionClass} href='/use-cases/meeting-follow-up#meeting-action-source'>باز کردن منبع اقدام جلسه</Link>
            <Link className={actionClass} href='/use-cases/meeting-follow-up#meeting-decision-markdown'>کپی فهرست تصمیم‌های جلسه</Link>
          </div>
        </section>

        <section id='availability' aria-labelledby='help-availability-title' tabIndex={-1} className={sectionClass}>
          <h2 id='help-availability-title' className={headingClass}>نصب و تعرفه‌ها</h2>
          <p className='mt-3'>برای هر سیستم‌عامل، وضعیت انتشار را در صفحهٔ دانلود ببینید. قیمت‌ها و خرید احتمالی هم‌بافت فقط در صفحهٔ تعرفه‌های خود هم‌بافت اعلام می‌شود.</p>
          <div className='mt-3 flex flex-wrap gap-x-5 gap-y-2'>
            <Link className={actionClass} href='/download'>وضعیت نسخه‌های نصبی</Link>
            <Link className={actionClass} href='/plans'>وضعیت تعرفه‌های هم‌بافت</Link>
          </div>
        </section>

        <section id='site-display' aria-labelledby='help-display-title' tabIndex={-1} className={sectionClass}>
          <h2 id='help-display-title' className={headingClass}>مشکل نمایش عکس یا فونت</h2>
          <p className='mt-3'>این راهنما برای ظاهر سایت فروش هم‌بافت است. اگر عکس داخل یک پروژه دیده نمی‌شود، ابتدا دسترسی همان فایل را از صاحب پروژه بپرسید.</p>
          <div className='mt-3 grid gap-2' data-testid='hambaft-display-checks'>
            <details className='rounded-lg border border-border p-3'>
              <summary className='cursor-pointer rounded font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
                فقط بعضی عکس‌ها نمی‌آیند
              </summary>
              <p className='mt-2'>ببینید مشکل در یک صفحه است یا در همهٔ صفحات. اگر فقط یک تصویر باز نمی‌شود، عنوان همان بخش را یادداشت کنید.</p>
              <p className='mt-2'>برای مقایسه، یک تصویر عمومی از همین سایت را مستقیم باز کنید. بازشدن این نمونه سالم‌بودن عکس اصلی را ثابت نمی‌کند.</p>
              <a className={`mt-2 ${actionClass}`} href='/images/hambaft-resource-project.svg' target='_blank' rel='noopener noreferrer'>
                بازکردن تصویر نمونه در زبانهٔ جدید
              </a>
            </details>
            <details className='rounded-lg border border-border p-3'>
              <summary className='cursor-pointer rounded font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
                نوشته خواناست ولی ظاهر فونت فرق دارد
              </summary>
              <p className='mt-2'>اگر فایل وبِ فونت در دسترس نباشد، مرورگر اول از «پیدا»ی نصب‌شده روی دستگاه (در صورت دسترسی) و بعد از قلم جایگزین استفاده می‌کند. اگر ظاهر نسخهٔ موبایل و رایانه فرق می‌کند، نام مرورگر و نوع دستگاه را یادداشت کنید. برای این بررسی نیازی به نصب فونت یا نرم‌افزار نیست.</p>
            </details>
            <details className='rounded-lg border border-border p-3'>
              <summary className='cursor-pointer rounded font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
                صفحه کامل بارگذاری نمی‌شود
              </summary>
              <p className='mt-2'>اگر در حال نوشتن هستید اول متن‌تان را نگه دارید. صفحهٔ عمومی را یک بار در زبانهٔ تازه باز کنید یا در مرورگر دیگری امتحان کنید. تنظیمات امنیتی را خاموش نکنید و برای امتحان نیازی به پاک‌کردن همهٔ داده‌های مرورگر نیست.</p>
            </details>
          </div>
          <Link className={`mt-3 ${actionClass}`} href='/help/contact'>چه اطلاعاتی برای گزارش خطا لازم است؟</Link>
        </section>

        <section id='support' aria-labelledby='help-support-title' tabIndex={-1} className={sectionClass} data-testid='hambaft-help-support'>
          <h2 id='help-support-title' className={headingClass}>اگر مشکل حل نشد</h2>
          <p className='mt-3'>هنوز راه تماس مستقیم با پشتیبانی هم‌بافت در این سایت فعال نیست. برای پیگیری، اطلاعات خطا را طبق راهنمای پشتیبانی آماده کنید.</p>
          <p className='mt-3'>برای پیگیری، متن خطا، نام مرورگر یا نسخهٔ برنامه، و آخرین کاری که قبل از خطا انجام دادید را یادداشت کنید. رمز، کد ورود و اطلاعات خصوصی را در گزارش نگذارید.</p>
          <Link className={`mt-3 ${actionClass}`} href='/help/contact'>راهنما و پشتیبانی هم‌بافت</Link>
        </section>
      </div>
    </div>
  );
}
