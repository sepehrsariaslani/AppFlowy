import Link from 'next/link';

const capabilities = [
  {
    id: 'projects',
    label: 'مدیریت پروژه',
    title: 'کارها و موعدها را یک‌جا ببینید',
    description: 'برای هر کار یک ردیف بسازید، وضعیتش را ثبت کنید و زیرتسک‌ها و وابستگی‌ها را در نماهای پشتیبانی‌شده کنار هم ببینید.',
    example: ['آماده‌سازی کاتالوگ', 'در حال انجام', '۲ زیرتسک'],
    details: 'نمای برد کارها را بر اساس وضعیت دسته‌بندی می‌کند. در تایم‌لاین وب هم می‌توانید وابستگی‌ها و تداخل زمان‌بندی را بررسی کنید.',
  },
  {
    id: 'databases',
    label: 'دیتابیس و نماها',
    title: 'یک دیتابیس، چند جور نمایش',
    description: 'همان اطلاعات را بسته به کارتان در جدول، برد، تقویم یا گالری ببینید. فیلترها کمک می‌کنند فقط داده‌های مرتبط را جلوی چشم داشته باشید.',
    example: ['برنامهٔ محتوایی', 'نمای تقویم', 'نمای جدول'],
    details: 'برای مثال، تاریخ انتشار را در تقویم ببینید و وضعیت و مسئول همان کارها را در جدول دنبال کنید، بدون اینکه اطلاعات را دوباره ثبت کنید.',
  },
  {
    id: 'documents',
    label: 'صفحه‌ها و یادداشت‌ها',
    title: 'جزئیات هر کار کنار خودِ کار بماند',
    description: 'صفحهٔ یک ردیف را باز کنید و توضیحات، یادداشت‌ها و چک‌لیست‌های مربوط به آن را همان‌جا نگه دارید.',
    example: ['راهنمای تحویل', 'یادداشت جلسه', 'چک‌لیست بازبینی'],
    details: 'مثلاً کنار تسک تحویل پروژه، نکته‌های جلسه و فهرست مواردی را که باید قبل از تحویل بازبینی شوند ثبت کنید.',
  },
] as const;

export default function HambaftCapabilities() {
  return (
    <section lang='fa' dir='rtl' id='hambaft-capabilities' aria-labelledby='hambaft-capabilities-title'
      className='mx-auto w-full max-w-[1320px] px-4 py-10 sm:px-7 md:py-16'
    >
      <div className='mb-8 flex flex-wrap items-end justify-between gap-5'>
        <div className='max-w-[620px]'>
          <h2 id='hambaft-capabilities-title' className='text-style-h2 font-bold text-text-primary'>
            یک فضای کار برای برنامه‌ریزی و انجام کار
          </h2>
          <p className='mt-3 text-base leading-7 text-text-secondary'>
            پروژه، اطلاعات و یادداشت‌های تیم را از هم جدا نکنید. این‌ها چند راه برای شروع کار در هم‌بافت‌اند.
          </p>
        </div>
        <div className='flex flex-wrap gap-2'>
          <Link href='/starter-kits' className='rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-medium hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'>
            دیدن قالب‌های آماده
          </Link>
          <Link href='/compare/hambaft-vs-notion' className='rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-medium hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'>
            مقایسهٔ هم‌بافت و Notion
          </Link>
        </div>
      </div>
      <div className='grid min-w-0 gap-4 md:grid-cols-3'>
        {capabilities.map((item) => (
          <article data-testid={`hambaft-capability-${item.id}`} key={item.id}
            className='min-w-0 rounded-2xl border border-border bg-white p-5 text-start sm:p-6'
          >
            <p className='text-sm font-semibold text-text-secondary'>{item.label}</p>
            <h3 className='mt-2 text-style-h4 font-bold text-text-primary'>{item.title}</h3>
            <p className='mt-3 text-sm leading-7 text-text-secondary'>{item.description}</p>
            <div className='mt-5 rounded-xl border border-border bg-gray-50 p-3'>
              <p className='text-xs font-medium text-text-secondary'>نمونهٔ نمایشی</p>
              <p className='mt-2 text-sm font-semibold text-text-primary'>{item.example[0]}</p>
              <ul className='mt-3 flex flex-wrap gap-2'>
                {item.example.slice(1).map((text) => (
                  <li className='rounded-full border border-border bg-white px-2.5 py-1 text-xs' key={text}>{text}</li>
                ))}
              </ul>
            </div>
            <details className='mt-4 border-t border-border pt-3'>
              <summary className='cursor-pointer rounded text-sm font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
                این کاربرد چطور کار می‌کند؟
              </summary>
              <p className='mt-2 text-sm leading-7 text-text-secondary'>{item.details}</p>
            </details>
          </article>
        ))}
      </div>
    </section>
  );
}
