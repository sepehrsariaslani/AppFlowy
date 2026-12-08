import Link from 'next/link';

const strengths = [
  {
    title: 'رابط راست‌چین',
    description: 'در مسیرهای فارسیِ وب، زبان و جهت نوشتار با تنظیم زبان هماهنگ می‌شود.',
    href: '/product',
    link: 'دیدن امکانات هم‌بافت',
  },
  {
    title: 'تاریخ شمسی در بخش‌های پشتیبانی‌شده',
    description: 'قالب‌بندی تاریخ در نماهایی که از locale فارسی استفاده می‌کنند، تقویم فارسی را به‌کار می‌گیرد.',
    href: '/product/calendar',
    link: 'بررسی نمای تقویم',
  },
  {
    title: 'جست‌وجوی سازگار با نوشتار فارسی',
    description: 'جست‌وجوی عنوان صفحه‌ها شکل‌های رایج حروف و رقم‌های فارسی و عربی را برای تطبیق یکسان می‌کند.',
    href: '/product/search',
    link: 'بررسی جست‌وجوی فضای کار',
  },
] as const;

export default function HambaftPersianWorkspace() {
  return (
    <section
      lang='fa'
      dir='rtl'
      id='hambaft-persian-workspace'
      aria-labelledby='hambaft-persian-workspace-title'
      data-testid='hambaft-persian-workspace'
      className='mx-auto w-full max-w-[1120px] px-4 py-10 sm:px-7 md:py-14'
    >
      <div className='rounded-2xl border border-border bg-gray-50 p-5 sm:p-8'>
        <div className='max-w-[720px]'>
          <p className='text-sm font-semibold text-text-secondary'>تجربهٔ فارسی در هم‌بافت</p>
          <h2 id='hambaft-persian-workspace-title' className='text-style-h2 mt-2 font-bold text-text-primary'>
            برای تیمی که هر روز به فارسی کار می‌کند
          </h2>
          <p className='mt-3 text-sm leading-7 text-text-secondary'>
            فارسی فقط در متن صفحه‌ها نیست: در مسیرهای پشتیبانی‌شده، جهت رابط، شیوهٔ نمایش تاریخ و جست‌وجوی عنوان‌ها هم با
            نوشتار فارسی هماهنگ است.
          </p>
        </div>
        <div className='mt-6 grid min-w-0 gap-3 md:grid-cols-3'>
          {strengths.map(({ title, description, href, link }) => (
            <article key={title} className='flex min-w-0 flex-col rounded-xl border border-border bg-white p-4 sm:p-5'>
              <h3 className='font-semibold text-text-primary'>{title}</h3>
              <p className='mt-2 text-sm leading-7 text-text-secondary'>{description}</p>
              <Link
                href={href}
                className='min-h-11 mt-auto inline-flex items-center pt-4 text-sm font-medium text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
              >
                {link}
              </Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
