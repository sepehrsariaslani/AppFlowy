import Link from 'next/link';

import ProductCards from '@/components/product/product-cards';
import { hambaftWorkspaceAction } from '@/lib/web-application';

const workflows = [
  {
    number: '۰۱',
    title: 'کار واقعی را انتخاب کنید',
    body: 'یک پروژه، فرایند یا مجموعه اطلاعاتی را که همین حالا پیگیری می‌کنید مشخص کنید.',
  },
  {
    number: '۰۲',
    title: 'ساختار ساده بسازید',
    body: 'از صفحه، دیتابیس یا قالب آماده شروع کنید و فقط اطلاعات لازم را وارد کنید.',
  },
  {
    number: '۰۳',
    title: 'با نماهای مختلف ادامه دهید',
    body: 'برای برنامه‌ریزی و مرور، از نمای مناسب همان داده استفاده کنید.',
  },
];

export default function ProductOverview() {
  return (
    <main
      lang='fa'
      dir='rtl'
      data-testid='hambaft-product-overview'
      className='mx-auto w-full max-w-[1240px] px-4 pb-20 pt-24 sm:px-7 sm:pt-32'
    >
      <header className='mx-auto max-w-[880px] text-center'>
        <p className='text-sm font-semibold text-text-secondary'>فضای کاری هم‌بافت</p>
        <h1 className='text-style-h1 mt-4 font-bold leading-tight text-text-primary'>
          ابزارهای تیم، کنار هم و به زبان خودتان
        </h1>
        <p className='mx-auto mt-5 max-w-[720px] text-base leading-8 text-text-secondary sm:text-lg'>
          مستندات، پروژه‌ها و اطلاعات کاری را در یک فضای منظم جمع کنید. هم‌بافت را با نیاز واقعی تیم شروع کنید و
          قدم‌به‌قدم گسترش دهید.
        </p>
        <div className='mt-7 flex flex-wrap justify-center gap-3'>
          <Link
            href={hambaftWorkspaceAction.href}
            data-testid='hambaft-product-workspace'
            className='min-h-11 inline-flex items-center rounded-lg bg-night-blue px-5 py-3 text-sm font-semibold text-white hover:bg-night-blue/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'
          >
            {hambaftWorkspaceAction.label}
          </Link>
          <Link
            href='/starter-kits'
            className='min-h-11 inline-flex items-center rounded-lg border border-border bg-white px-5 py-3 text-sm font-semibold text-text-primary hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'
          >
            دیدن قالب‌های شروع
          </Link>
        </div>
      </header>

      <section aria-labelledby='hambaft-product-feature-title' className='mt-16 sm:mt-20'>
        <div className='mb-7 flex flex-wrap items-end justify-between gap-4'>
          <div className='max-w-[680px]'>
            <h2 id='hambaft-product-feature-title' className='text-style-h2 font-bold text-text-primary'>
              یک نگاه به امکانات هم‌بافت
            </h2>
            <p className='mt-3 text-sm leading-7 text-text-secondary'>
              هر بخش را جداگانه ببینید؛ صفحهٔ هر قابلیت، دامنهٔ نسخهٔ فعلی را هم توضیح می‌دهد.
            </p>
          </div>
          <Link
            href='/compare/hambaft-vs-notion'
            className='text-sm font-semibold text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
          >
            مقایسهٔ هم‌بافت و Notion
          </Link>
          <Link
            href='/product/all-features'
            data-testid='hambaft-product-all-features'
            className='text-sm font-semibold text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
          >
            دیدن فهرست کامل ۳۲۶ قابلیت
          </Link>
        </div>
        <ProductCards />
      </section>

      <section aria-labelledby='hambaft-product-workflow-title' className='mt-20 border-y border-border py-12 sm:py-16'>
        <div className='max-w-[620px]'>
          <h2 id='hambaft-product-workflow-title' className='text-style-h2 font-bold text-text-primary'>
            با یک جریان کاری واقعی شروع کنید
          </h2>
          <p className='mt-3 text-sm leading-7 text-text-secondary'>
            برای شروع، لازم نیست همه‌چیز را یک‌باره منتقل کنید. یک کار مشخص را انتخاب کنید و همان را در هم‌بافت پیش
            ببرید.
          </p>
        </div>
        <ol className='mt-7 grid gap-3 md:grid-cols-3'>
          {workflows.map((step) => (
            <li key={step.number} className='rounded-xl border border-border bg-white p-5'>
              <span className='text-sm font-semibold text-text-secondary'>{step.number}</span>
              <h3 className='mt-3 text-base font-bold text-text-primary'>{step.title}</h3>
              <p className='mt-2 text-sm leading-7 text-text-secondary'>{step.body}</p>
            </li>
          ))}
        </ol>
        <div className='mt-6 flex flex-wrap gap-x-5 gap-y-3 text-sm'>
          <Link
            href='/use-cases'
            className='font-semibold text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
          >
            دیدن نمونه‌کارها
          </Link>
          <Link
            href='/help'
            className='font-semibold text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
          >
            رفتن به راهنمای فارسی
          </Link>
          <Link
            href='/download'
            className='font-semibold text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
          >
            بررسی نسخه‌های هم‌بافت
          </Link>
        </div>
      </section>

      <section
        aria-labelledby='hambaft-product-pricing-title'
        className='mt-16 rounded-2xl border border-border bg-gray-50 p-5 sm:p-8'
      >
        <div className='flex flex-wrap items-center justify-between gap-5'>
          <div className='max-w-[690px]'>
            <h2 id='hambaft-product-pricing-title' className='text-style-h3 font-bold text-text-primary'>
              پیش از شروع، وضعیت نسخه و تعرفه را ببینید
            </h2>
            <p className='mt-3 text-sm leading-7 text-text-secondary'>
              اطلاعات ورود، نصب و خرید را شفاف نگه می‌داریم؛ اگر خرید یا نسخه‌ای منتشر نشده باشد، همان‌جا اعلام می‌شود.
            </p>
          </div>
          <div className='flex flex-wrap gap-3'>
            <Link
              href='/plans'
              className='min-h-11 inline-flex items-center rounded-lg border border-border bg-white px-4 py-2 text-sm font-semibold text-text-primary hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
            >
              وضعیت تعرفه‌ها
            </Link>
            <Link
              href='/help/contact'
              className='min-h-11 inline-flex items-center rounded-lg bg-night-blue px-4 py-2 text-sm font-semibold text-white hover:bg-night-blue/90 focus-visible:outline focus-visible:outline-2'
            >
              خواندن راهنمای پشتیبانی
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
