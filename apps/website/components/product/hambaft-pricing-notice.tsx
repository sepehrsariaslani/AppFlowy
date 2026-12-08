import Link from 'next/link';

export default function HambaftPricingNotice() {
  return (
    <section
      lang='fa'
      dir='rtl'
      aria-labelledby='hambaft-pricing-title'
      data-testid='hambaft-home-pricing'
      className='mx-auto my-12 w-[calc(100%-2rem)] max-w-[1120px] rounded-2xl border border-border bg-white px-5 py-9 sm:px-10'
    >
      <div className='flex flex-wrap items-center justify-between gap-5'>
        <div>
          <h2 id='hambaft-pricing-title' className='text-style-h2 font-bold text-text-primary'>
            تعرفه‌های هم‌بافت
          </h2>
          <p className='mt-3 text-base leading-7 text-text-secondary'>
            قیمت سرانهٔ ماهانه و سالانه را ببینید؛ پرداخت اینترنتی هنوز فعال نشده است.
          </p>
        </div>
        <Link
          href='/plans'
          className='rounded-lg border border-border px-4 py-2.5 text-sm font-medium hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
        >
          دیدن قیمت‌ها و دورهٔ پرداخت
        </Link>
      </div>
    </section>
  );
}
