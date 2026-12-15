import Link from 'next/link';

import HambaftBreadcrumbs from '@/components/layout/hambaft-breadcrumbs';
import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';
import { hambaftWorkspaceAction, hambaftWorkspaceUrl } from '@/lib/web-application';

const path = '/use-cases/sales-invoice';
const title = 'ساخت فاکتور فروش با زیرجدول در هم‌بافت';
const description =
  'دو فایل نمونهٔ فاکتور و اقلام را وارد کنید و با زیرجدول، ردیف‌های هر فاکتور را در صفحهٔ خودش ببینید.';

export const metadata = hambaftPageMetadata(path, `${title} | هم‌بافت`, description);

export default function SalesInvoiceGuidePage() {
  return (
    <div
      lang='fa'
      dir='rtl'
      data-testid='hambaft-sales-invoice-guide'
      className='mx-auto w-full max-w-[900px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, description)} />
      <HambaftBreadcrumbs current='فاکتور فروش' parents={[{ href: '/use-cases', label: 'کاربردها' }]} />
      <header className='mt-5'>
        <h1 className='text-style-h1 font-bold text-text-primary'>{title}</h1>
        <p className='mt-4 text-base leading-8 text-text-secondary'>
          اطلاعات اصلی هر فاکتور در یک جدول می‌ماند و کالاها و خدمات در جدول اقلام ثبت می‌شوند. زیرجدول کمک می‌کند اقلام
          مرتبط را داخل صفحهٔ همان فاکتور ببینید.
        </p>
      </header>

      <section
        aria-labelledby='sales-invoice-files'
        className='mt-8 rounded-2xl border border-border bg-gray-50 p-5 sm:p-7'
      >
        <h2 id='sales-invoice-files' className='text-style-h4 font-bold text-text-primary'>
          فایل‌های نمونه
        </h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          هر دو فایل را دریافت کنید و هر کدام را جداگانه وارد کنید. ستون شمارهٔ فاکتور در فایل اقلام فقط برای تطبیق
          نمونه‌هاست؛ خودش ارتباط دیتابیسی نمی‌سازد.
        </p>
        <div className='mt-4 flex flex-wrap gap-3'>
          <a
            href='/starter-files/hambaft-invoices.csv'
            download='hambaft-invoices.csv'
            className='rounded-lg bg-night-blue px-4 py-2.5 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2'
          >
            دریافت فایل فاکتورها
          </a>
          <a
            href='/starter-files/hambaft-invoice-items.csv'
            download='hambaft-invoice-items.csv'
            className='rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-text-primary focus-visible:outline focus-visible:outline-2'
          >
            دریافت فایل اقلام فاکتور
          </a>
          {hambaftWorkspaceUrl && (
            <Link
              href={hambaftWorkspaceAction.href}
              className='rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-text-primary focus-visible:outline focus-visible:outline-2'
            >
              باز کردن ورک‌اسپیس
            </Link>
          )}
        </div>
        <Link
          href='/starter-kits#hambaft-starter-import'
          className='mt-3 inline-flex min-h-11 items-center rounded text-sm font-medium text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
        >
          راهنمای ورود فایل‌های نمونه
        </Link>
      </section>

      <section aria-labelledby='sales-invoice-steps' className='mt-8'>
        <h2 id='sales-invoice-steps' className='text-style-h4 font-bold text-text-primary'>
          وصل کردن اقلام به فاکتور
        </h2>
        <ol className='mt-4 list-decimal space-y-3 pe-6 text-sm leading-8 text-text-secondary'>
          <li>
            در ورک‌اسپیس، فایل فاکتورها را وارد کنید تا جدول فاکتورها ساخته شود. فایل اقلام را هم جدا وارد کنید تا جدول
            اقلام فاکتور ساخته شود.
          </li>
          <li>
            در نمای جدولی فاکتورها، تنظیمات نما را باز کنید و «افزودن زیرجدول» را بزنید. جدول اقلام فاکتور را به‌عنوان
            جدول مقصد انتخاب کنید.
          </li>
          <li>
            صفحهٔ یک فاکتور را باز کنید. در بخش زیرجدول، «افزودن یا پیوند ردیف» را بزنید و ردیف‌هایی را که شمارهٔ
            فاکتورشان با همان فاکتور یکی است پیوند دهید.
          </li>
          <li>
            برای فاکتور تازه، ردیف اقلام را از همان بخش ایجاد یا پیوند کنید. پیوند باعث می‌شود ردیف مربوط در زیرجدول آن
            فاکتور دیده شود.
          </li>
        </ol>
      </section>

      <aside
        aria-labelledby='sales-invoice-readiness'
        className='mt-8 rounded-xl border border-border p-5 text-sm leading-7 text-text-secondary'
      >
        <h2 id='sales-invoice-readiness' className='font-semibold text-text-primary'>
          پیش از ثبت فاکتور واقعی
        </h2>
        <p className='mt-2'>
          این‌ها داده‌های نمونه‌اند، نه فاکتور رسمی یا سامانهٔ حسابداری. شماره‌ها دستی هستند؛ فایل‌ها شماره‌گذاری
          خودکار، ارتباط ردیف‌ها یا فرمول جمع و مالیات را ایجاد نمی‌کنند.
        </p>
        <p className='mt-2'>
          اگر یک کالا در دو فاکتور تکرار شده، برای هر فاکتور یک ردیف جدا در جدول اقلام داشته باشید. اگر جدول کالا هم دارید،
          هر دو ردیف می‌توانند به همان کالای کاتالوگ اشاره کنند، ولی ردیف اقلام را بین دو فاکتور مشترک نکنید.
        </p>
        <p className='mt-2'>
          در نسخه‌ای که استفاده می‌کنید، اول با دو فاکتور آزمایشی بررسی کنید که ویرایش مبلغ یک ردیف روی فاکتور دیگر
          اثر نمی‌گذارد و بعد از بارگذاری دوباره، مبلغ و جمع هر فاکتور درست می‌ماند. اگر فرمول یا رول‌آپ تنظیم کرده‌اید،
          جمع آن را جدا از جمع زیرجدول بررسی کنید.
        </p>
      </aside>
    </div>
  );
}
