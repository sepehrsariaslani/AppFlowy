import Link from 'next/link';

import HambaftBreadcrumbs from '@/components/layout/hambaft-breadcrumbs';
import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';
import { hambaftUseCases } from '@/lib/hambaft-use-cases';

const path = '/use-cases';
const title = 'کاربردهای هم‌بافت | Hambaft';
const description =
  'با نمونه‌های فارسی، مدیریت پروژه، برنامه‌ریزی انتشار محتوا، پیگیری مشتری، پیگیری جلسه و ثبت دخل‌وخرج را در هم‌بافت امتحان کنید.';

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
        {hambaftUseCases.map(({ href, label, question, description }) => (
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
