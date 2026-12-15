import Link from 'next/link';

import HambaftBreadcrumbs from '@/components/layout/hambaft-breadcrumbs';
import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';

const path = '/use-cases/meeting-follow-up';
const title = 'پیگیری اقدام‌های جلسه با هم‌بافت | Hambaft';
const description = 'تصمیم‌های جلسه را به اقدام‌های مشخص با مسئول و موعد تبدیل کنید. با یک جدول رایگان فارسی شروع کنید.';
const filename = 'hambaft-meeting-follow-up.csv';
const examples = [
  ['بازبینی طرح صفحهٔ ورود', 'تیم طراحی', 'در حال انجام'],
  ['ارسال جمع‌بندی جلسه', 'مدیر پروژه', 'انجام‌شده'],
  ['بررسی نتیجهٔ آزمون', 'تیم محصول', 'باز'],
] as const;

export const metadata = hambaftPageMetadata(path, title, description);

export default function MeetingFollowUpPage() {
  return (
    <div lang='fa' dir='rtl' data-testid='hambaft-meeting-follow-up'
      className='mx-auto w-full max-w-[1040px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, description)} />
      <HambaftBreadcrumbs current='پیگیری جلسه' parents={[{ href: '/use-cases', label: 'کاربردها' }]} />
      <header className='max-w-[700px]'>
        <h1 className='text-style-h1 font-bold text-text-primary'>پیگیری اقدام‌های جلسه</h1>
        <p className='mt-4 text-base leading-8 text-text-secondary'>
          وقتی جلسه تمام شد، برای هر اقدام یک مسئول و موعد مشخص کنید تا جلسهٔ بعد معلوم باشد چه چیزی جلو رفته و چه چیزی هنوز باز است.
        </p>
      </header>
      <div className='mt-8 grid min-w-0 gap-4 md:grid-cols-2'>
        <section aria-labelledby='meeting-follow-up-steps' className='min-w-0 rounded-2xl border border-border bg-white p-5 sm:p-7'>
          <h2 id='meeting-follow-up-steps' className='text-style-h4 font-bold text-text-primary'>بعد از جلسه چه کار کنیم؟</h2>
          <ol className='mt-4 list-decimal space-y-3 ps-5 text-sm leading-7 text-text-secondary'>
            <li>تصمیم‌ها را در یادداشت جلسه نگه دارید. فقط مواردی را وارد جدول کنید که اقدام مشخصی دارند.</li>
            <li>برای هر اقدام یک ردیف بسازید و قبل از پایان جلسه، مسئول و موعد را با تیم مشخص کنید.</li>
            <li>جلسهٔ بعد اول موارد باز را مرور کنید. نتیجه را در یادداشت همان ردیف ثبت کنید و وضعیت را به‌روز کنید.</li>
          </ol>
        </section>
        <section aria-labelledby='meeting-follow-up-example' className='min-w-0 rounded-2xl border border-border bg-white p-5 sm:p-7'>
          <h2 id='meeting-follow-up-example' className='text-style-h4 font-bold text-text-primary'>نمونهٔ اقدام‌ها</h2>
          <p className='mt-2 text-xs text-text-secondary'>دادهٔ نمایشی</p>
          <table className='mt-3 w-full table-fixed text-start text-xs leading-6 sm:text-sm'>
            <caption className='sr-only'>سه اقدام نمونهٔ جلسه</caption>
            <thead>
              <tr>{['اقدام', 'مسئول', 'وضعیت'].map((label) => (
                <th key={label} scope='col' className='border-b border-border pe-2 pb-2 text-start'>{label}</th>
              ))}</tr>
            </thead>
            <tbody>{examples.map(([task, owner, status]) => (
              <tr key={task} className='border-b border-border last:border-0'>
                <th scope='row' className='break-words py-2 pe-2 text-start font-medium'>{task}</th>
                <td className='break-words py-2 pe-2 text-text-secondary'>{owner}</td>
                <td className='break-words py-2 pe-2 text-text-secondary'>{status}</td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      </div>
      <section id='meeting-first-summary' aria-labelledby='meeting-first-summary-title'
        data-testid='hambaft-meeting-first-summary-guide'
        className='mt-5 scroll-mt-28 rounded-2xl border border-border bg-white p-5 sm:p-7'>
        <h2 id='meeting-first-summary-title' className='text-lg font-bold text-text-primary'>
          نخستین خلاصهٔ جلسه را پیش از ذخیره ببینید
        </h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          اگر جلسه متن یا یادداشت دارد و «پیش‌نمایش خلاصهٔ تازه» را می‌بینید، روی آن بزنید و نتیجه را مرور کنید.
          تا «ذخیره به‌عنوان اولین خلاصه» را نزنید، سند تغییر نمی‌کند. اگر متن یا یادداشت در این فاصله تغییر کند،
          پیش‌نویس قبلی ذخیره نمی‌شود.
        </p>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          این مسیر جلسه را ضبط نمی‌کند و در همهٔ نسخه‌ها یا فضاهای کاری لزوماً در دسترس نیست.
        </p>
      </section>

      <section id='meeting-transcript-time' aria-labelledby='meeting-transcript-time-title'
        data-testid='hambaft-meeting-time-guide' className='mt-5 scroll-mt-28 rounded-2xl border border-border bg-white p-5 sm:p-7'>
        <h2 id='meeting-transcript-time-title' className='text-lg font-bold text-text-primary'>حرف‌های مربوط به یک تصمیم را در متن جلسه پیدا کنید</h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          اگر متن جلسه در اپ وب ثبت شده و گزینهٔ «فیلتر بر اساس زمان ثبت‌شده» را می‌بینید، برای مرور آخر جلسه فقط «از زمان» را پر کنید. برای مرور ابتدای جلسه فقط «تا زمان» را پر کنید. زمان از شروع جلسه حساب می‌شود. برای مثال، <bdi dir='ltr'>۱۵:۰۰</bdi> یعنی دقیقهٔ پانزدهم، نه ساعت سه بعدازظهر.
        </p>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          اگر زمان نامعتبر باشد یا «از زمان» بعد از «تا زمان» باشد، آخرین بازهٔ اعمال‌شده باقی می‌ماند. زمان را اصلاح کنید و دوباره «اعمال فیلتر زمان» را بزنید.
        </p>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          فیلتر مدل را دوباره اجرا نمی‌کند و متن جلسه را تغییر نمی‌دهد. بخش‌هایی که زمان ثبت‌شده ندارند در نتیجهٔ فیلتر زمان دیده نمی‌شوند. بعد از مرور، اقدام را خودتان در جدول ثبت کنید.
        </p>
      </section>
      <section id='meeting-action-source' aria-labelledby='meeting-action-source-title'
        className='mt-5 scroll-mt-28 rounded-2xl border border-border bg-white p-5 sm:p-7'>
        <h2 id='meeting-action-source-title' className='text-lg font-bold text-text-primary'>
          منبع یک اقدام را پیش از ثبت بررسی کنید
        </h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          اگر کنار اقدام در اپ وب «باز کردن متن جلسه» یا «باز کردن یادداشت‌ها» را می‌بینید، همان را بزنید.
          اگر در آن تب فقط یک ارجاع معتبر وجود داشته باشد و بند در صفحه نمایش داده شود، به همان بند می‌روید.
          اگر دکمهٔ منبع «چند ارجاع» را نشان می‌دهد، تب باز می‌شود بی‌آنکه به یک بند خاص بپرد. در آن تب، بندهای مربوط را بررسی کنید.
        </p>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          اگر پس از دیدن منبع، «بازگشت به اقدام‌های جلسه» را می‌بینید، با آن به همان اقدام برگردید.
          تا وقتی خلاصه عوض نشده، تیک‌های قبلی سر جایشان می‌مانند. اگر وسط کار خلاصه عوض شد، خلاصهٔ تازه را دوباره بررسی کنید.
        </p>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          اگر دکمهٔ منبع نیست، از متن یا یادداشت جلسه بررسی کنید که اقدام درست برداشت شده. باز کردن منبع دوباره
          خلاصه نمی‌سازد و چیزی در جدول تسک ثبت نمی‌کند.
        </p>
      </section>
      <section id='meeting-action-checklist' aria-labelledby='meeting-action-checklist-title'
        className='mt-5 scroll-mt-28 rounded-2xl border border-border bg-white p-5 sm:p-7'>
        <h2 id='meeting-action-checklist-title' className='text-lg font-bold text-text-primary'>
          از پیش‌نمایش جلسه چک‌لیست بگیرید
        </h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          اگر در نسخهٔ وب گزینهٔ «مرور کارهای پیگیری» را می‌بینید، «انتخاب همهٔ اقدام‌های نمایش‌داده‌شده» را بزنید و
          تیک مواردی را که نمی‌خواهید بردارید. سپس می‌توانید انتخاب‌ها را به‌صورت چک‌لیست مارک‌داون کپی کنید.
          اگر فقط یک مورد لازم دارید و دکمهٔ «کپی اقدام» را کنار آن می‌بینید، همان متن را جداگانه کپی کنید؛ تیک‌های دیگر عوض نمی‌شوند.
        </p>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          انتخاب فقط روی موارد همین پیش‌نمایش اثر می‌گذارد و به‌تنهایی چیزی کپی نمی‌کند. این گزینه در جدول تسک نمی‌سازد؛
          برای هر اقدام هنوز خودتان باید مسئول و موعد مشخص کنید.
        </p>
      </section>
      <section id='meeting-decision-markdown' aria-labelledby='meeting-decision-markdown-title'
        className='mt-5 scroll-mt-28 rounded-2xl border border-border bg-white p-5 sm:p-7'>
        <h2 id='meeting-decision-markdown-title' className='text-lg font-bold text-text-primary'>
          تصمیم‌های جلسه را به‌شکل فهرست کپی کنید
        </h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          اگر در اپ وب «مرور تصمیم‌های ثبت‌شده» را می‌بینید، آن را باز کنید. «کپی تصمیم‌های نمایش‌داده‌شده به‌صورت مارک‌داون»
          برای چسباندن در یک سند یا یادداشت به شما فهرست ساده می‌دهد، نه چک‌لیست اقدام.
        </p>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          فقط تصمیم‌های همین پیش‌نمایش کپی می‌شوند؛ متن جلسه و ارجاع‌ها کپی نمی‌شوند. این کار تسک نمی‌سازد و چیزی را برای کسی نمی‌فرستد.
        </p>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          اگر کنار یک تصمیم دکمهٔ بازکردن یادداشت یا متن جلسه هست، اول همان قسمت را بررسی کنید. اگر «چند ارجاع» می‌بینید، تب باز می‌شود تا بندهای مربوط را بررسی کنید.
          بدون ارجاع معتبر به همین جلسه، دکمهٔ منبع نشان داده نمی‌شود.
          اگر پس از دیدن منبع «بازگشت به تصمیم جلسه» را می‌بینید، با آن به همان تصمیم برگردید. اگر خلاصه در این فاصله تغییر کرده، خلاصهٔ تازه را دوباره بررسی کنید.
          اگر فقط یک جمله لازم دارید و «کپی تصمیم» را می‌بینید، همان را بزنید تا فقط متن همان تصمیم کپی شود.
        </p>
      </section>
      <p className='mt-6 max-w-[720px] text-sm leading-7 text-text-secondary'>
        این جدول برای ثبت دستی است. جلسه را ضبط نمی‌کند، خلاصه نمی‌سازد و به‌صورت خودکار به کسی پیام یا یادآوری نمی‌فرستد.
      </p>
      <div className='mt-4 flex flex-wrap gap-3'>
        <a href={`/starter-files/${filename}`} download={filename} data-testid='hambaft-meeting-follow-up-csv'
          className='inline-flex rounded-lg bg-night-blue px-4 py-2.5 text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2'>
          دانلود قالب اقدام‌های جلسه
        </a>
        <Link href='/starter-kits#starter-meeting-follow-up'
          className='inline-flex rounded-lg border border-border px-4 py-2.5 text-sm font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
          دیدن قالب و راهنمای ورود فایل
        </Link>
      </div>
    </div>
  );
}
