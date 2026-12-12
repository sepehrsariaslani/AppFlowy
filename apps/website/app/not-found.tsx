import type { Metadata } from 'next';

const title = 'صفحه پیدا نشد | هم‌بافت';
const description = 'اگر پیوندی دیگر کار نمی‌کند، از راهنما یا صفحهٔ اصلی هم‌بافت ادامه دهید.';

export const metadata: Metadata = {
  title,
  description,
  robots: { index: false, follow: false },
  alternates: null,
  icons: { icon: [{ url: '/hambaft-mark.svg', type: 'image/svg+xml', sizes: 'any' }] },
  openGraph: null,
  twitter: null,
};

const linkClass =
  'inline-flex min-h-11 items-center rounded-lg px-4 py-2 text-sm font-semibold ' +
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

export default function HambaftNotFound() {
  return (
    <section
      lang='fa'
      dir='rtl'
      aria-labelledby='hambaft-not-found-title'
      className='mx-auto w-full max-w-[960px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'
      data-testid='hambaft-not-found'
    >
      <div className='rounded-2xl border border-border bg-white p-5 sm:p-9'>
        <p className='text-sm text-text-secondary'>خطای ۴۰۴</p>
        <h1 id='hambaft-not-found-title' className='mt-3 text-style-h1 font-bold text-text-primary'>
          این صفحه پیدا نشد
        </h1>
        <p className='mt-4 max-w-[520px] text-base leading-8 text-text-secondary'>
          ممکن است نشانی اشتباه وارد شده باشد یا صفحه جابه‌جا شده باشد. از خانه یا راهنمای هم‌بافت ادامه دهید.
        </p>
        <nav className='mt-6 flex flex-wrap gap-3' aria-label='مسیرهای پیشنهادی هم‌بافت'>
          <a href='/' className={`${linkClass} bg-black text-white`}>
            خانهٔ هم‌بافت
          </a>
          <a href='/help#search-help' className={`${linkClass} border border-border text-text-primary`}>
            جست‌وجو در راهنمای هم‌بافت
          </a>
        </nav>
      </div>
    </section>
  );
}
