import Link from 'next/link';

import DisplayIssueTemplate from './display-issue-template';

import HambaftBreadcrumbs from '@/components/layout/hambaft-breadcrumbs';
import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';

const path = '/help/contact';
const title = 'راهنما و پشتیبانی هم‌بافت | Hambaft';
const description = 'راه‌های پیگیری مشکل ورود، کار با پروژه و پرسش‌های خرید در هم‌بافت.';
const linkClass = 'inline-flex rounded text-sm font-semibold text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2';

export const metadata = hambaftPageMetadata(path, title, description);

export default function HambaftSupportPage() {
  return (
    <div lang='fa' dir='rtl' data-testid='hambaft-contact'
      className='mx-auto w-full max-w-[960px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, description)} />
      <HambaftBreadcrumbs current='راهنما و پشتیبانی' parents={[{ href: '/help', label: 'راهنما' }]} />
      <h1 className='text-style-h1 font-bold text-text-primary'>راهنما و پشتیبانی هم‌بافت</h1>
      <p className='mt-4 max-w-[640px] text-base leading-8 text-text-secondary'>
        فرم تماس یا نشانی پشتیبانی هم‌بافت فعلاً در این سایت فعال نیست. این صفحه اطلاعاتی از شما نمی‌گیرد.
      </p>
      <div className='mt-8 grid min-w-0 gap-4 sm:grid-cols-2'>
        <section aria-labelledby='contact-access-title' className='min-w-0 rounded-2xl border border-border p-5 sm:p-6'>
          <h2 id='contact-access-title' className='text-style-h4 font-bold text-text-primary'>ورود و دسترسی</h2>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            اگر وارد شده‌اید ولی صفحه یا پروژه‌ای را نمی‌بینید، از مسئول همان فضای کاری بخواهید دسترسی حسابی را که با آن وارد شده‌اید، بررسی کند.
          </p>
          <Link href='/help#login' className={`mt-3 ${linkClass}`}>راهنمای ورود و دسترسی</Link>
        </section>
        <section aria-labelledby='contact-sales-title' className='min-w-0 rounded-2xl border border-border p-5 sm:p-6'>
          <h2 id='contact-sales-title' className='text-style-h4 font-bold text-text-primary'>خرید و تعرفه‌ها</h2>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            وضعیت خرید هم‌بافت را در صفحهٔ تعرفه‌ها ببینید. فرم فروش AppFlowy متعلق به همان پروژه است و برای خرید هم‌بافت نیست.
          </p>
          <Link href='/plans' className={`mt-3 ${linkClass}`}>وضعیت تعرفه‌های هم‌بافت</Link>
        </section>
        <section aria-labelledby='contact-report-title' className='min-w-0 rounded-2xl border border-border p-5 sm:col-span-2 sm:p-6'>
          <h2 id='contact-report-title' className='text-style-h4 font-bold text-text-primary'>اگر خطایی دیدید، چه چیزی یادداشت کنید؟</h2>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            نام مرورگر یا نسخهٔ برنامه، کاری که قبل از خطا انجام دادید و متن خطا را برای پیگیری نزد خودتان نگه دارید. رمز، کد ورود یا اطلاعات خصوصی پروژه را وارد گزارش نکنید.
          </p>
          <DisplayIssueTemplate />
          <div className='mt-3 flex flex-wrap gap-x-5 gap-y-2'>
            <Link href='/help#site-display' className={linkClass}>راهنمای رفع مشکل عکس یا فونت</Link>
            <Link href='/help' className={linkClass}>همهٔ موضوع‌های راهنما</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
