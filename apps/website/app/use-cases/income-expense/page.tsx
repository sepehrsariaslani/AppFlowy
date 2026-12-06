import Link from 'next/link';

import HambaftBreadcrumbs from '@/components/layout/hambaft-breadcrumbs';
import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';

const path = '/use-cases/income-expense';
const title = 'ثبت دخل‌وخرج ساده | هم‌بافت';
const description = 'با قالب فارسی و رایگان هم‌بافت، دریافت‌ها و هزینه‌ها را دستی در یک جدول ثبت کنید.';
const filename = 'hambaft-income-expense.csv';
const examples = [
  ['دریافت بابت طراحی پوستر', 'دریافت', '۱٬۵۰۰٬۰۰۰'],
  ['چاپ پوستر', 'هزینه', '۲۵۰٬۰۰۰'],
  ['خرید پاکت', 'هزینه', '۹۰٬۰۰۰'],
] as const;

export const metadata = hambaftPageMetadata(path, title, description);

export default function IncomeExpensePage() {
  return (
    <div lang='fa' dir='rtl' data-testid='hambaft-income-expense'
      className='mx-auto w-full max-w-[1040px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, description)} />
      <HambaftBreadcrumbs current='ثبت دخل‌وخرج' parents={[{ href: '/use-cases', label: 'کاربردها' }]} />
      <header className='max-w-[680px]'>
        <h1 className='text-style-h1 font-bold text-text-primary'>ثبت دخل‌وخرج ساده</h1>
        <p className='mt-4 leading-8 text-text-secondary'>از یک جدول شروع کنید تا مشخص باشد هر مبلغ از کجا آمده یا برای چه خرج شده است.</p>
      </header>
      <section aria-labelledby='income-expense-sample' className='mt-8 min-w-0 rounded-2xl border border-border bg-white p-5 sm:p-7'>
        <h2 id='income-expense-sample' className='text-style-h4 font-bold text-text-primary'>نمونهٔ ثبت دریافت و هزینه</h2>
        <p className='mt-2 text-sm text-text-secondary'>سه ردیف ساختگی از فایل نمونه، بدون واحد پول مشخص</p>
        <table className='mt-3 w-full table-fixed text-start text-xs leading-6 sm:text-sm'>
          <caption className='sr-only'>شرح، نوع گردش و مبلغ سه ردیف نمونه</caption>
          <thead><tr>{['شرح', 'نوع گردش', 'مبلغ'].map((label) => (
            <th key={label} scope='col' className='border-b border-border pe-2 pb-2 text-start'>{label}</th>
          ))}</tr></thead>
          <tbody>{examples.map(([label, direction, amount]) => (
            <tr key={label} className='border-b border-border last:border-0'>
              <th scope='row' className='break-words py-2 pe-2 text-start font-medium'>{label}</th>
              <td className='py-2 pe-2 text-text-secondary'>{direction}</td>
              <td className='py-2 pe-2 text-text-secondary'><bdi dir='ltr'>{amount}</bdi></td>
            </tr>
          ))}</tbody>
        </table>
      </section>
      <ol className='mt-6 list-decimal space-y-2 ps-5 text-sm leading-7 text-text-secondary'>
        <li>برای هر دریافت یا هزینه یک ردیف بگذارید و تاریخ و دستهٔ آن را بنویسید.</li>
        <li>مبلغ را مثبت وارد کنید و برای مشخص‌کردن دریافت یا هزینه از ستون «نوع گردش» استفاده کنید.</li>
        <li>برای کل جدول یک واحد مبلغ انتخاب کنید و اعداد با واحد متفاوت را با هم مخلوط نکنید.</li>
      </ol>
      <p className='mt-4 text-sm leading-7 text-text-secondary'>
        این قالب فقط برای ثبت دستی است: به بانک وصل نمی‌شود، مانده را خودکار حساب نمی‌کند و جای نرم‌افزار حسابداری نیست.
      </p>
      <div className='mt-4 flex flex-wrap gap-3'>
        <a href={`/starter-files/${filename}`} download={filename}
          className='inline-flex rounded-lg bg-night-blue px-4 py-2.5 text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2'>
          دانلود قالب دخل‌وخرج
        </a>
        <Link href='/starter-kits#hambaft-starter-import'
          className='inline-flex rounded-lg border border-border px-4 py-2.5 text-sm font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
          راهنمای ورود فایل به فضای کار
        </Link>
      </div>
    </div>
  );
}
