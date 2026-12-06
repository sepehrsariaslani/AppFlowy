import Link from 'next/link';

import HambaftBreadcrumbs from '@/components/layout/hambaft-breadcrumbs';
import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';

const path = '/use-cases/content-planning';
const title = 'برنامه‌ریزی محتوا با هم‌بافت | Hambaft';
const description = 'با یک جدول فارسی برای ایده‌ها، بازبینی و زمان انتشار شروع کنید و قالب رایگان برنامهٔ محتوا را بگیرید.';
const download = 'hambaft-content-plan.csv';
const rows = [
  ['عکس محصول تازه', 'اینستاگرام', 'آمادهٔ بازبینی'],
  ['راهنمای انتخاب رنگ', 'وبلاگ', 'در حال نگارش'],
  ['پاسخ به پرسش مشتری', 'استوری', 'ایده'],
] as const;
const columns = ['محتوا', 'کانال', 'وضعیت'] as const;
const surface = 'min-w-0 rounded-2xl border border-border bg-white p-5 sm:p-7';
const link = 'inline-flex rounded-lg px-4 py-2.5 text-sm font-semibold focus-visible:outline focus-visible:outline-2';

export const metadata = hambaftPageMetadata(path, title, description);

export default function HambaftContentPlanning() {
  return (
    <div lang='fa' dir='rtl' data-testid='hambaft-content-planning'
      className='mx-auto w-full max-w-[1040px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, description)} />
      <HambaftBreadcrumbs current='برنامه‌ریزی محتوا' parents={[{ href: '/use-cases', label: 'کاربردها' }]} />
      <header className='max-w-[680px]'>
        <p className='mb-2 text-sm font-medium text-text-secondary'>برای تیم‌های محتوا و فروشگاه‌ها</p>
        <h1 className='text-style-h1 font-bold text-text-primary'>برنامه‌ریزی انتشار محتوا</h1>
        <p className='mt-4 text-base leading-8 text-text-secondary'>
          وقتی عکس، متن و بازبینی دست آدم‌های مختلف است، یک جدول مشترک نشان می‌دهد چه چیزی آماده است و چه چیزی هنوز باید بازبینی شود.
        </p>
      </header>
      <div className='mt-7 grid min-w-0 gap-4 md:grid-cols-2'>
        <section aria-labelledby='hambaft-content-week-title' className={surface}>
          <h2 id='hambaft-content-week-title' className='text-style-h4 font-bold text-text-primary'>چطور برنامهٔ هفته را بچینید؟</h2>
          <ol className='mt-4 list-decimal space-y-3 ps-5 text-sm leading-7 text-text-secondary'>
            <li>برای هر عکس، مقاله یا استوری یک ردیف ثبت کنید و کانال آن را مشخص کنید.</li>
            <li>وضعیت را از «ایده» تا «آمادهٔ بازبینی» و «منتشر شد» در همان ردیف به‌روز کنید.</li>
            <li>روز انتشار را جدا از موعد بازبینی ثبت کنید. در نسخه‌ای که نمای تقویم دارد، روز انتشار را به ستون تاریخ آن نما وصل کنید.</li>
          </ol>
        </section>
        <section aria-labelledby='hambaft-content-sample-title' className={surface}>
          <div className='mb-4 flex flex-wrap items-center gap-2'>
            <h2 id='hambaft-content-sample-title' className='text-style-h4 font-bold text-text-primary'>نمونهٔ جدول محتوا</h2>
            <span className='rounded-full border border-border px-2.5 py-1 text-xs text-text-secondary'>دادهٔ نمایشی</span>
          </div>
          <table className='w-full table-fixed text-start text-xs leading-6 sm:text-sm'>
            <thead>
              <tr>{columns.map((name) => <th key={name} scope='col' className='border-b border-border pe-2 pb-2 text-start'>{name}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map(([content, channel, stage]) => (
                <tr key={content} className='border-b border-border last:border-0'>
                  <th scope='row' className='break-words py-2.5 pe-2 text-start font-medium'>{content}</th>
                  <td className='break-words py-2.5 pe-2 text-text-secondary'>{channel}</td>
                  <td className='break-words py-2.5 text-text-secondary'>{stage}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
      <p className='mt-6 max-w-[720px] text-sm leading-7 text-text-secondary'>
        فایل زیر فقط جدول شروع است. به شبکه‌های اجتماعی وصل نمی‌شود و چیزی را خودکار منتشر نمی‌کند.
      </p>
      <div className='mt-4 flex flex-wrap gap-3'>
        <a href={`/starter-files/${download}`} download={download} data-testid='hambaft-content-csv'
          className={`${link} bg-night-blue text-white`}
        >دانلود قالب فارسی محتوا</a>
        <Link href='/starter-kits#hambaft-starter-import' className={`${link} border border-border text-text-primary`}>
          راهنمای وارد کردن جدول
        </Link>
      </div>
    </div>
  );
}
