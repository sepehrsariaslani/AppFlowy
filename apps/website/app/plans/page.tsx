import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';
import Link from 'next/link';

import { hambaftWorkspaceAction } from '@/lib/web-application';

const title = 'تعرفه‌ها و اشتراک هم‌بافت | Hambaft';
const description = 'وضعیت تعرفه‌ها، اشتراک و خرید هم‌بافت را ببینید و با امکانات فضای کار آشنا شوید.';

export const metadata = hambaftPageMetadata('/plans', title, description);

const questions = [
  {
    id: 'upstream',
    question: 'قیمت‌های AppFlowy برای هم‌بافت هم معتبرند؟',
    answer: 'نه. تعرفه‌ها و اشتراک‌های AppFlowy مربوط به خدمات خود آن است و به حساب هم‌بافت منتقل نمی‌شود.',
  },
  {
    id: 'starters',
    question: 'بدون خرید چطور یک نمونه امتحان کنم؟',
    answer: 'فایل‌های نمونهٔ CSV رایگان‌اند و برای دریافت فایل لازم نیست چیزی بخرید یا حساب بسازید. برای واردکردن فایل به فضای کار، از نسخهٔ پشتیبانی‌شده و دسترسی ویرایش استفاده کنید.',
    href: '/starter-kits',
    link: 'دیدن قالب‌های رایگان',
  },
  {
    id: 'versions',
    question: 'از کجا بفهمم نسخهٔ وب یا نصبی آماده است؟',
    answer: 'صفحهٔ نسخه‌ها نشان می‌دهد الان کدام مسیر وب یا لینک نصب برای هم‌بافت اعلام شده است. فایل‌های پروژهٔ اصلی AppFlowy، فایل نصب هم‌بافت نیستند.',
    href: '/download',
    link: 'دیدن وضعیت نسخه‌ها',
  },
  {
    id: 'billing',
    question: 'آیا الان برای هم‌بافت پرداخت یا تمدید خودکار انجام می‌شود؟',
    answer: 'از این صفحه هیچ خرید، پرداخت یا تمدیدی انجام نمی‌شود. شرایط تمدید و لغو هنوز منتشر نشده است؛ بخش «پیش از خرید» وضعیت فعلی را توضیح می‌دهد.',
    href: '#hambaft-purchase-status',
    link: 'خواندن وضعیت خرید',
  },
] as const;

export default function HambaftPlansPage() {
  return (
    <section lang='fa' dir='rtl' aria-labelledby='hambaft-plans-title' data-testid='hambaft-plans'
      className='mx-auto w-full max-w-[960px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema('/plans', title, description)} />
      <div className='rounded-2xl border border-border bg-white p-5 sm:p-9'>
        <h1 id='hambaft-plans-title' className='text-style-h1 font-bold text-text-primary'>تعرفه‌های هم‌بافت</h1>
        <p className='mt-4 max-w-[620px] text-base leading-8 text-text-secondary'>
          تعرفه‌های هم‌بافت هنوز اعلام نشده‌اند. فعلاً از این صفحه نمی‌شود اشتراک یا قالب خرید.
        </p>
        <div className='mt-6 flex flex-wrap items-center gap-3'>
          <Link href='/starter-kits'
            className='inline-flex min-h-11 items-center rounded-lg bg-night-blue px-4 py-2.5 text-sm font-medium text-white hover:bg-night-blue/90 focus-visible:outline focus-visible:outline-2'
            data-testid='hambaft-plans-starters'
          >
            دیدن قالب‌های رایگان
          </Link>
          <Link href={hambaftWorkspaceAction.href}
            className='inline-flex min-h-11 items-center rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-text-primary hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
            data-testid='hambaft-plans-workspace'
          >
            {hambaftWorkspaceAction.label}
          </Link>
        </div>
        <p className='mt-3 text-sm leading-7 text-text-secondary'>
          دریافت فایل نمونهٔ CSV رایگان است و به ساخت حساب نیاز ندارد.
        </p>
      </div>
      <section aria-labelledby='hambaft-purchase-status' data-testid='hambaft-purchase-status'
        className='mt-6 rounded-xl border border-border bg-gray-50 p-4 text-sm leading-7 text-text-secondary sm:p-5'
      >
        <h2 id='hambaft-purchase-status' className='scroll-mt-28 text-style-h4 font-bold text-text-primary'>پیش از خرید چه چیزهایی اعلام می‌شود؟</h2>
        <p className='mt-2'>
          شرایط خرید و اشتراک هم‌بافت در این سایت هنوز منتشر نشده است. هنگام فعال شدن خرید، مبلغ، دورهٔ اشتراک و شرایط تمدید و لغو باید در مسیر خرید هم‌بافت مشخص باشند. اسناد AppFlowy در پاورقی جای این اطلاعات را نمی‌گیرند.
        </p>
      </section>
      <section aria-labelledby='hambaft-plans-faq' className='mt-9'>
        <h2 id='hambaft-plans-faq' className='text-style-h4 font-bold text-text-primary'>پرسش‌های متداول</h2>
        <div className='mt-4 grid gap-2' data-testid='hambaft-plans-faq'>
          {questions.map((entry) => (
            <details key={entry.id} data-testid={`hambaft-plan-faq-${entry.id}`}
              className='min-w-0 rounded-xl border border-border bg-white px-4'
            >
              <summary className='min-h-11 cursor-pointer rounded py-3 text-sm font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
                {entry.question}
              </summary>
              <p className='mb-3 text-sm leading-7 text-text-secondary'>{entry.answer}</p>
              {'href' in entry && (
                <Link href={entry.href}
                  className='mb-3 inline-flex min-h-9 items-center rounded text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
                >
                  {entry.link}
                </Link>
              )}
            </details>
          ))}
        </div>
      </section>
    </section>
  );
}
