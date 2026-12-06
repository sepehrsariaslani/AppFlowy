import Link from 'next/link';

import HambaftBreadcrumbs from '@/components/layout/hambaft-breadcrumbs';
import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';

const path = '/use-cases/customer-follow-up';
const title = 'پیگیری درخواست مشتری با هم‌بافت | Hambaft';
const description = 'درخواست‌های تماس، پیام و مراجعهٔ حضوری را در یک جدول فارسی ثبت کنید و موعد پیگیری بعدی را از یاد نبرید.';
const filename = 'hambaft-customer-follow-up.csv';
const rows = [
  ['بررسی موجودی رنگ', 'تماس', 'در انتظار بررسی'],
  ['ارسال راهنمای انتخاب مدل', 'پیام', 'در حال پیگیری'],
  ['تأیید دریافت مشخصات', 'حضوری', 'بسته شد'],
] as const;
const headings = ['عنوان درخواست', 'کانال', 'وضعیت'] as const;
const panel = 'min-w-0 rounded-2xl border border-border bg-white p-5 sm:p-7';
const action = 'inline-flex rounded-lg px-4 py-2.5 text-sm font-semibold focus-visible:outline focus-visible:outline-2';

export const metadata = hambaftPageMetadata(path, title, description);

export default function HambaftCustomerFollowUp() {
  return (
    <div lang='fa' dir='rtl' data-testid='hambaft-customer-follow-up'
      className='mx-auto w-full max-w-[1040px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, description)} />
      <HambaftBreadcrumbs current='پیگیری مشتری' parents={[{ href: '/use-cases', label: 'کاربردها' }]} />
      <header className='max-w-[680px]'>
        <p className='mb-2 text-sm font-medium text-text-secondary'>برای تیم‌های فروش و خدمات مشتری</p>
        <h1 className='text-style-h1 font-bold text-text-primary'>پیگیری درخواست‌های مشتری</h1>
        <p className='mt-4 text-base leading-8 text-text-secondary'>
          وقتی درخواست‌ها از تماس، پیام و مراجعهٔ حضوری می‌رسند، یک جدول مشترک نشان می‌دهد چه چیزی هنوز جواب نگرفته و قدم بعدی چیست.
        </p>
      </header>
      <div className='mt-7 grid min-w-0 gap-4 md:grid-cols-2'>
        <section className={panel} aria-labelledby='hambaft-follow-up-steps'>
          <h2 id='hambaft-follow-up-steps' className='text-style-h4 font-bold text-text-primary'>از اولین درخواست تا بستن پیگیری</h2>
          <ol className='mt-4 list-decimal space-y-3 ps-5 text-sm leading-7 text-text-secondary'>
            <li>هر درخواست را یک بار ثبت کنید. در عنوان بنویسید چه چیزی باید بررسی شود و کانال را جدا مشخص کنید.</li>
            <li>در «موعد پیگیری» زمان اقدام بعدی و در «یادداشت» خودِ اقدام را بنویسید؛ مثلاً «موجودی رنگ را از انبار بپرس».</li>
            <li>هر صبح ردیف‌های باز را به‌ترتیب موعد مرور کنید. وقتی پاسخ نهایی را دادید، وضعیت را به «بسته شد» تغییر دهید.</li>
          </ol>
        </section>
        <section className={panel} aria-labelledby='hambaft-follow-up-sample'>
          <div className='mb-4 flex flex-wrap items-center gap-2'>
            <h2 id='hambaft-follow-up-sample' className='text-style-h4 font-bold text-text-primary'>نمونهٔ جدول پیگیری</h2>
            <span className='rounded-full border border-border px-2.5 py-1 text-xs text-text-secondary'>دادهٔ نمایشی</span>
          </div>
          <table className='w-full table-fixed text-start text-xs leading-6 sm:text-sm'>
            <caption className='sr-only'>سه درخواست نمونه از قالب پیگیری مشتری</caption>
            <thead>
              <tr>{headings.map((name) => <th key={name} scope='col' className='border-b border-border pe-2 pb-2 text-start'>{name}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map(([request, channel, status]) => (
                <tr key={request} className='border-b border-border last:border-0'>
                  <th scope='row' className='break-words py-2.5 pe-2 text-start font-medium'>{request}</th>
                  <td className='break-words py-2.5 pe-2 text-text-secondary'>{channel}</td>
                  <td className='break-words py-2.5 text-text-secondary'>{status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
      <p className='mt-6 max-w-[720px] text-sm leading-7 text-text-secondary'>
        این قالب یک جدول شروع است؛ به سامانهٔ فروش وصل نمی‌شود و پیام یا یادآوری خودکار نمی‌فرستد. برای امتحان اول از همین ردیف‌های ساختگی استفاده کنید.
      </p>
      <div className='mt-4 flex flex-wrap gap-3'>
        <a href={`/starter-files/${filename}`} download={filename} data-testid='hambaft-follow-up-csv'
          className={`${action} bg-night-blue text-white`}
        >دانلود قالب پیگیری مشتری</a>
        <Link href='/starter-kits#hambaft-starter-import' className={`${action} border border-border text-text-primary`}>
          راهنمای وارد کردن جدول
        </Link>
      </div>
    </div>
  );
}
