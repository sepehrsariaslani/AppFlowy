import SeoData from '@/components/layout/seo-data';
import HambaftPricingCards from '@/components/product/hambaft-pricing-cards';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';
import { hambaftPricingBasis } from '@/lib/hambaft-pricing';
import { hambaftProductFeatures } from '@/lib/hambaft-product';
import Link from 'next/link';

const title = 'تعرفه‌های هم‌بافت | قیمت پلن‌های رایگان، پلاس و تجاری';
const description = 'تعرفهٔ سرانهٔ هم‌بافت، پرداخت ماهانه و سالانه، مبنای تبدیل قیمت و وضعیت فعلی پرداخت زرین‌پال.';

export const metadata = hambaftPageMetadata('/plans', title, description);

const questions = [
  {
    id: 'pricing',
    question: 'قیمت پلن‌های پولی چطور محاسبه شده است؟',
    answer:
      'مبنای محاسبه، یک‌دهم معادل ریالی قیمت‌های دلاری مرجع است: هر دلار ۳۰۰٬۰۰۰ تومان و هر تومان ۱۰ ریال. قیمت سرانهٔ پلن پلاس و تجاری با این فرمول به ریال نمایش داده می‌شود.',
  },
  {
    id: 'billing',
    question: 'پرداخت و فعال‌سازی اشتراک الان انجام می‌شود؟',
    answer:
      'خیر. حساب پذیرندهٔ زرین‌پال و اتصال پرداخت به فعال‌سازی پلن هنوز آماده نیستند. هیچ خرید، پرداخت یا تمدیدی انجام نمی‌شود و پلن پولی تا تکمیل اتصال واقعی فعال نخواهد شد.',
    href: '#hambaft-purchase-status',
    link: 'دیدن وضعیت پرداخت',
  },
  {
    id: 'starters',
    question: 'بدون پرداخت چطور هم‌بافت را بررسی کنم؟',
    answer:
      'فایل‌های نمونهٔ CSV رایگان‌اند و برای دریافت فایل لازم نیست حساب بسازید یا خرید کنید. برای استفاده از فضای کار وب، ورود و دسترسی ویرایش لازم است.',
    href: '/starter-kits',
    link: 'دریافت فایل‌های نمونهٔ رایگان',
  },
  {
    id: 'versions',
    question: 'از کجا وضعیت نسخه‌های قابل استفاده را ببینم؟',
    answer: 'صفحهٔ نسخه‌ها وضعیت مسیر وب و انتشار نصب‌کننده‌های هم‌بافت را جداگانه توضیح می‌دهد.',
    href: '/download',
    link: 'دیدن وضعیت نسخه‌ها',
  },
] as const;
const availableProductFeatures = hambaftProductFeatures.filter(({ slug }) =>
  ['docs', 'projects', 'databases', 'calendar', 'search', 'forms', 'ai'].includes(slug)
);
const limitedProductFeatures = hambaftProductFeatures.filter(({ slug }) =>
  ['agents', 'enterprise-search', 'meeting-notes', 'wiki', 'automations', 'sites'].includes(slug)
);

export default function HambaftPlansPage() {
  return (
    <section
      lang='fa'
      dir='rtl'
      aria-labelledby='hambaft-plans-title'
      data-testid='hambaft-plans'
      className='mx-auto w-full max-w-[1240px] px-4 pb-20 pt-28 sm:px-7 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema('/plans', title, description)} />
      <header className='mx-auto max-w-[780px] text-center'>
        <p className='text-sm font-semibold text-text-secondary'>تعرفهٔ فضای کار هم‌بافت</p>
        <h1 id='hambaft-plans-title' className='text-style-h1 mt-3 font-bold text-text-primary'>
          پلنی را انتخاب کنید که با کار تیم شما جور است
        </h1>
        <p className='mt-4 text-base leading-8 text-text-secondary'>
          هزینهٔ سرانه را با دورهٔ پرداخت دلخواه ببینید. امکاناتی که در صفحهٔ محصول معرفی شده‌اند بر اساس نسخهٔ واقعی
          هم‌بافت هستند؛ محدودیت هر پلن فقط بعد از آماده‌شدن اشتراک اعلام می‌شود.
        </p>
      </header>

      <section aria-label='پلن‌ها و قیمت‌ها' className='mt-10'>
        <HambaftPricingCards />
      </section>

      <section aria-labelledby='hambaft-plans-features' className='mt-16'>
        <header className='max-w-[760px]'>
          <h2 id='hambaft-plans-features' className='text-style-h2 font-bold text-text-primary'>
            پیش از انتخاب پلن، امکانات هم‌بافت را ببینید
          </h2>
          <p className='mt-3 text-sm leading-7 text-text-secondary'>
            هر صفحه دامنهٔ نسخهٔ فعلی و نمونهٔ کاربرد همان قابلیت را توضیح می‌دهد. هنوز ویژگی یا محدودیت جداگانه‌ای به
            پلن‌های پولی وصل نشده است.
          </p>
        </header>
        <ul data-testid='hambaft-plans-core-features' className='mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3'>
          {availableProductFeatures.map((feature) => (
            <li key={feature.slug}>
              <Link
                href={`/product/${feature.slug}`}
                className='block h-full rounded-xl border border-border bg-white p-5 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
              >
                <h3 className='text-base font-bold text-text-primary'>{feature.name}</h3>
                <p className='mt-2 text-sm leading-6 text-text-secondary'>{feature.description}</p>
                <span className='mt-3 inline-flex text-sm font-medium underline underline-offset-4'>دیدن جزئیات</span>
              </Link>
            </li>
          ))}
        </ul>
        <section
          aria-labelledby='hambaft-plans-limited-features'
          data-testid='hambaft-plans-limited-features'
          className='mt-10 rounded-2xl border border-border bg-gray-50 p-5 sm:p-7'
        >
          <header className='max-w-[760px]'>
            <h3 id='hambaft-plans-limited-features' className='text-style-h3 font-bold text-text-primary'>
              قابلیت‌های محدود یا وابسته به نسخه
            </h3>
            <p className='mt-3 text-sm leading-7 text-text-secondary'>
              این بخش‌ها در نسخهٔ کد هم‌بافت کامل نیستند یا به سرویس و نسخهٔ نصبی وابسته‌اند؛ آن‌ها را جزو امکانات
              تضمین‌شدهٔ پلن‌های قابل‌خرید حساب نکرده‌ایم. پیش از استفاده، وضعیت دقیق هر مورد را ببینید.
            </p>
          </header>
          <ul className='mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
            {limitedProductFeatures.map((feature) => (
              <li key={feature.slug}>
                <Link
                  href={`/product/${feature.slug}`}
                  data-testid={`hambaft-plans-limited-${feature.slug}`}
                  className='block h-full rounded-xl border border-border bg-white p-4 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
                >
                  <span className='text-xs font-medium text-text-secondary'>{feature.category}</span>
                  <h4 className='mt-2 font-bold text-text-primary'>{feature.name}</h4>
                  <span className='mt-3 inline-flex text-sm font-medium underline underline-offset-4'>بررسی وضعیت</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <Link
          href='/product/all-features'
          data-testid='hambaft-plans-all-features'
          className='min-h-11 mt-5 inline-flex items-center rounded-lg border border-border bg-white px-4 py-2 text-sm font-semibold text-text-primary hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
        >
          دیدن ممیزی کامل ۳۲۶ قابلیت
        </Link>
      </section>

      <p
        data-testid='hambaft-pricing-rate'
        className='mx-auto mt-5 max-w-[900px] text-center text-xs leading-6 text-text-secondary'
      >
        مبنای تعرفهٔ پیشنهادی هم‌بافت: یک‌دهم قیمت دلاری مرجع، با نرخ اعلام‌شدهٔ هر دلار{' '}
        {hambaftPricingBasis.tomanPerUsd.toLocaleString('fa-IR')} تومان؛ مبالغ به ریال نمایش داده شده‌اند.
      </p>

      <section
        id='hambaft-purchase-status'
        aria-labelledby='hambaft-purchase-status-title'
        data-testid='hambaft-purchase-status'
        className='mt-8 rounded-2xl border border-border bg-gray-50 p-5 sm:p-7'
      >
        <h2 id='hambaft-purchase-status-title' className='text-style-h4 font-bold text-text-primary'>
          وضعیت پرداخت و خرید
        </h2>
        <p className='mt-2 max-w-[900px] text-sm leading-7 text-text-secondary'>
          حساب پذیرندهٔ زرین‌پال و اتصال پرداخت به فعال‌سازی اشتراک هم‌بافت هنوز آماده نیستند. قیمت‌ها برای تصمیم‌گیری
          نمایش داده می‌شوند؛ فعلاً هیچ مبلغی دریافت نمی‌شود و پرداخت، ثبت سفارش یا تغییر سطح دسترسی انجام نمی‌شود.
        </p>
        <div className='mt-4 flex flex-wrap gap-3'>
          <Link
            href='/product'
            className='min-h-10 inline-flex items-center rounded-lg border border-border bg-white px-4 py-2 text-sm font-semibold text-text-primary hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
          >
            دیدن امکانات هم‌بافت
          </Link>
          <Link
            href='/starter-kits'
            data-testid='hambaft-plans-starters'
            className='min-h-10 inline-flex items-center rounded-lg border border-border bg-white px-4 py-2 text-sm font-semibold text-text-primary hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
          >
            دریافت فایل نمونهٔ CSV رایگان
          </Link>
        </div>
      </section>

      <section aria-labelledby='hambaft-plans-faq' className='mx-auto mt-12 max-w-[900px]'>
        <h2 id='hambaft-plans-faq' className='text-style-h3 font-bold text-text-primary'>
          پرسش‌های متداول دربارهٔ تعرفه
        </h2>
        <div className='mt-4 grid gap-2' data-testid='hambaft-plans-faq'>
          {questions.map((entry) => (
            <details
              key={entry.id}
              data-testid={`hambaft-plan-faq-${entry.id}`}
              className='min-w-0 rounded-xl border border-border bg-white px-4'
            >
              <summary className='min-h-11 cursor-pointer rounded py-3 text-sm font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
                {entry.question}
              </summary>
              <p className='mb-3 text-sm leading-7 text-text-secondary'>{entry.answer}</p>
              {'href' in entry && (
                <Link
                  href={entry.href}
                  className='min-h-9 mb-3 inline-flex items-center rounded text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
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
