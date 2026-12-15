import Link from 'next/link';

import HambaftBreadcrumbs from '@/components/layout/hambaft-breadcrumbs';
import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';

const path = '/use-cases/client-approval';
const title = 'پیگیری تأیید تحویل مشتری | هم‌بافت';
const description = 'با یک جدول فارسی، نسخهٔ تحویلی، مسئول پیگیری و بازخورد مشتری را در یک جا ثبت کنید.';
const filename = 'hambaft-client-approval.csv';

export const metadata = hambaftPageMetadata(path, title, description);

export default function ClientApprovalPage() {
  return (
    <div lang='fa' dir='rtl' data-testid='hambaft-client-approval'
      className='mx-auto w-full max-w-[1040px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'>
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, description)} />
      <HambaftBreadcrumbs current='تأیید تحویل مشتری' parents={[{ href: '/use-cases', label: 'کاربردها' }]} />
      <header className='max-w-[700px]'>
        <h1 className='text-style-h1 font-bold text-text-primary'>پیگیری تأیید تحویل مشتری</h1>
        <p className='mt-4 text-base leading-8 text-text-secondary'>
          اگر چند خروجی برای چند مشتری دارید، اول مشخص کنید هر خروجی دست کیست، تا کی باید جواب بگیرید و آخرین بازخورد چه بوده.
        </p>
      </header>
      <div className='mt-8 grid min-w-0 gap-4 md:grid-cols-2'>
        <section aria-labelledby='client-approval-steps' className='min-w-0 rounded-2xl border border-border p-5 sm:p-7'>
          <h2 id='client-approval-steps' className='text-style-h4 font-bold text-text-primary'>از ارسال تا تحویل</h2>
          <ol className='mt-4 list-decimal space-y-3 ps-5 text-sm leading-7 text-text-secondary'>
            <li>برای هر خروجی یک ردیف بگذارید و نام پروژه، مسئول پیگیری و موعد پاسخ را ثبت کنید.</li>
            <li>بعد از ارسال فایل از مسیر معمول تیم، وضعیت را «منتظر تأیید» بگذارید. اگر اصلاح خواستند، بازخورد را کنار همان خروجی ثبت کنید.</li>
            <li>پس از دریافت تأیید، وضعیت را تغییر دهید و در یادداشت یا مرجع تیم مشخص کنید کدام نسخه تأیید شده است.</li>
          </ol>
        </section>
        <section aria-labelledby='client-approval-example' className='min-w-0 rounded-2xl border border-border bg-gray-50 p-5 sm:p-7'>
          <h2 id='client-approval-example' className='text-style-h4 font-bold text-text-primary'>یک ردیف از فایل نمونه</h2>
          <p className='mt-2 text-sm text-text-secondary'>دادهٔ نمایشی</p>
          <dl className='mt-4 grid gap-2 text-sm leading-7'>
            <div><dt className='font-semibold'>خروجی</dt><dd>طرح صفحهٔ محصول</dd></div>
            <div><dt className='font-semibold'>مرحلهٔ تأیید</dt><dd>منتظر تأیید</dd></div>
            <div><dt className='font-semibold'>مسئول پیگیری</dt><dd>تیم طراحی</dd></div>
            <div><dt className='font-semibold'>بازخورد</dt><dd>انتخاب چیدمان نهایی</dd></div>
          </dl>
        </section>
      </div>
      <p className='mt-6 max-w-[720px] text-sm leading-7 text-text-secondary'>
        این جدول برای پیگیری دستی داخل تیم است. برای مشتری پیام نمی‌فرستد، از او امضا نمی‌گیرد و جای تأیید رسمی نیست.
      </p>
      <div className='mt-4 flex flex-wrap gap-3'>
        <a href={`/starter-files/${filename}`} download={filename}
          className='rounded-lg bg-night-blue px-4 py-2.5 text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2'>
          دانلود قالب تأیید تحویل
        </a>
        <Link href='/starter-kits#hambaft-starter-import'
          className='rounded-lg border border-border px-4 py-2.5 text-sm font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
          راهنمای ورود فایل
        </Link>
        <Link href='/use-cases/project-management#project-step-deliver'
          className='rounded-lg border border-border px-4 py-2.5 text-sm font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
          بازگشت به مرحلهٔ تحویل پروژه
        </Link>
      </div>
    </div>
  );
}
