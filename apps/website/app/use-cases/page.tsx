import Link from 'next/link';

import HambaftBreadcrumbs from '@/components/layout/hambaft-breadcrumbs';
import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';

const path = '/use-cases';
const title = 'کاربردهای هم‌بافت | Hambaft';
const description =
  'با نمونه‌های فارسی، مدیریت پروژه، برنامه‌ریزی انتشار محتوا، پیگیری مشتری، پیگیری جلسه و ثبت دخل‌وخرج را در هم‌بافت امتحان کنید.';
const cases = [
  {
    href: '/use-cases/project-management',
    label: 'مدیریت پروژه',
    question: 'الان هر کار دست کیست؟',
    description: 'با یک جدول مشترک، مسئول و موعد را ثبت کنید و کارهای آمادهٔ بازبینی را از بقیه جدا ببینید.',
  },
  {
    href: '/use-cases/content-planning',
    label: 'برنامه‌ریزی محتوا',
    question: 'این هفته چه چیزی آمادهٔ انتشار است؟',
    description: 'ایده‌ها، کانال انتشار و وضعیت بازبینی را کنار هم نگه دارید و با یک جدول فارسی شروع کنید.',
  },
  {
    href: '/use-cases/customer-follow-up',
    label: 'پیگیری مشتری',
    question: 'کدام درخواست هنوز پاسخ نگرفته؟',
    description: 'درخواست‌ها را یک‌جا ثبت کنید و با موعد پیگیری، مشخص کنید اقدام بعدی چیست.',
  },
  {
    href: '/use-cases/meeting-follow-up',
    label: 'پیگیری جلسه',
    question: 'بعد از جلسه، قدم بعدی با کیست؟',
    description: 'تصمیم‌ها را به فهرستی از اقدام‌ها با مسئول، موعد و وضعیت تبدیل کنید.',
  },
  {
    href: '/use-cases/client-approval',
    label: 'تأیید تحویل مشتری',
    question: 'کدام خروجی هنوز منتظر پاسخ است؟',
    description: 'با یک جدول فارسی، نسخهٔ تحویلی، مسئول پیگیری و بازخورد مشتری را در یک جا ثبت کنید.',
  },
  {
    href: '/use-cases/income-expense',
    label: 'ثبت دخل‌وخرج',
    question: 'این مبلغ از کجا آمد یا برای چه خرج شد؟',
    description: 'دریافت و هزینه را با تاریخ و دسته ثبت کنید و با یک فایل نمونهٔ رایگان شروع کنید.',
  },
  {
    href: '/use-cases/sales-invoice',
    label: 'فاکتور فروش',
    question: 'هر فاکتور چه ردیف کالاهایی دارد؟',
    description: 'فاکتورها و اقلام را در دو جدول نگه دارید و از زیرجدول برای دیدن ردیف‌های هر فاکتور استفاده کنید.',
  },
] as const;

export const metadata = hambaftPageMetadata(path, title, description);

export default function HambaftUseCasesPage() {
  return (
    <div
      lang='fa'
      dir='rtl'
      data-testid='hambaft-use-cases'
      className='mx-auto w-full max-w-[1080px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, description)} />
      <HambaftBreadcrumbs current='کاربردها' />
      <h1 className='text-style-h1 font-bold text-text-primary'>کاربردهای هم‌بافت</h1>
      <p className='mt-3 max-w-[680px] text-base leading-8 text-text-secondary'>
        یک کار واقعی را انتخاب کنید. این نمونه‌ها کمک می‌کنند ببینید چطور می‌شود با یک جدول کوچک شروع کرد.
      </p>
      <ul className='mt-8 grid min-w-0 gap-4 sm:grid-cols-2'>
        {cases.map(({ href, label, question, description }) => (
          <li key={href} className='min-w-0 rounded-2xl border border-border bg-white p-5 sm:p-7'>
            <p className='text-sm text-text-secondary'>{question}</p>
            <h2 className='text-style-h4 mt-2 font-bold text-text-primary'>{label}</h2>
            <p className='mt-3 text-sm leading-7 text-text-secondary'>{description}</p>
            <Link
              href={href}
              className='mt-4 inline-flex rounded text-sm font-semibold text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
            >
              نمونهٔ {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
