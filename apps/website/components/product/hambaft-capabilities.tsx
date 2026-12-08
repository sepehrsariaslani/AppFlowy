import Link from 'next/link';

const capabilities = [
  {
    id: 'docs',
    label: 'نوشتن و دانش تیمی',
    title: 'مستندات و یادداشت‌ها را کنار کار نگه دارید',
    description: 'راهنماها، تصمیم‌ها و یادداشت‌های پروژه را در صفحه‌های ساختاریافته و تو‌در‌تو مرتب کنید.',
    example: ['راهنمای تحویل', 'صفحه‌های تو‌در‌تو', 'یادداشت پروژه'],
    details:
      'هر پروژه می‌تواند صفحه‌ای برای توضیح‌ها و جزئیات خود داشته باشد؛ دسترسی‌ها تابع فضای کاری و نسخهٔ مورد استفاده‌اند.',
    href: '/product/docs',
  },
  {
    id: 'projects',
    label: 'برنامه‌ریزی و اجرا',
    title: 'مسیر پروژه را از کارهای کوچک بسازید',
    description: 'وضعیت، موعد و جزئیات هر کار را ثبت کنید و پروژه را در نماهای متناسب با تیم مرور کنید.',
    example: ['آماده‌سازی کاتالوگ', 'در حال انجام', 'بازبینی عکس‌ها'],
    details: 'نمونه‌های فارسی مدیریت پروژه و برنامه‌ریزی محتوا، شیوهٔ شروع با دادهٔ واقعی را نشان می‌دهند.',
    href: '/product/projects',
  },
  {
    id: 'databases',
    label: 'داده و نماها',
    title: 'یک مجموعه داده، چند جور نمایش',
    description: 'جدول‌ها و اطلاعات کاری را با ویژگی‌ها و فیلترها مرتب کنید و نما را برای مرحلهٔ بعد عوض کنید.',
    example: ['برنامهٔ محتوایی', 'نمای تقویم', 'نمای جدول'],
    details: 'اطلاعات یکسان را در نماهای جدول، برد، تقویم و دیگر نماهای پشتیبانی‌شده دنبال کنید.',
    href: '/product/databases',
  },
  {
    id: 'calendar',
    label: 'زمان‌بندی و پیگیری',
    title: 'موعدها را در تقویم همان دیتابیس ببینید',
    description: 'ردیف‌های تاریخ‌دار را در نمای روز، هفته یا ماه مرور کنید و جزئیات را کنار هر موعد نگه دارید.',
    example: ['موعد بازبینی', 'نمای تقویم', 'دیتابیس پروژه'],
    details: 'نمای تقویم از دادهٔ همان دیتابیس استفاده می‌کند و تقویم مستقل چندمنبعی نیست.',
    href: '/product/calendar',
  },
  {
    id: 'search',
    label: 'یافتن اطلاعات',
    title: 'صفحه‌های مجاز را با جست‌وجوی فارسی پیدا کنید',
    description: 'عنوان صفحه‌ها را جست‌وجو کنید و در نسخهٔ وب نتایج فضاهای کاری در دسترس را ببینید.',
    example: ['عبارت جست‌وجو', 'اصلاح شکل حروف فارسی', 'نتیجهٔ فضای مجاز'],
    details: 'جست‌وجوی فعلی بر عنوان تکیه دارد؛ جست‌وجوی متن کامل همهٔ اسناد ارائه نمی‌شود.',
    href: '/product/search',
  },
  {
    id: 'forms',
    label: 'ثبت اطلاعات',
    title: 'پاسخ را مستقیم در دیتابیس ثبت کنید',
    description: 'از فرم‌های داخلی متصل به دیتابیس برای ثبت درخواست‌ها و اطلاعات ساختاریافته استفاده کنید.',
    example: ['درخواست مشتری', 'سؤال‌های هدفمند', 'دیتابیس درخواست‌ها'],
    details:
      'فرم‌های معرفی‌شده در هم‌بافت بخشی از فضای کار هستند و به دیتابیس وصل می‌شوند؛ فرم عمومی مستقل روی سایت نیستند.',
    href: '/product/forms',
  },
  {
    id: 'ai',
    label: 'قابلیت‌های در حال گسترش',
    title: 'پیشنهاد هوشمند، با مرور و انتخاب شما',
    description: 'در نسخه‌های پشتیبانی‌شده از ابزارهای انتخابی برای بعضی کارهای نوشتاری کمک بگیرید.',
    example: ['متن انتخاب‌شده', 'پیش‌نویس تازه', 'اعمال پس از بازبینی'],
    details:
      'دامنهٔ ابزارهای هوش مصنوعی به نسخه و تنظیم‌های آن وابسته است؛ عامل خودکار یا سرویس ابری عمومی معرفی نمی‌شود.',
    href: '/product/ai',
  },
] as const;

export default function HambaftCapabilities() {
  return (
    <section
      lang='fa'
      dir='rtl'
      id='hambaft-capabilities'
      aria-labelledby='hambaft-capabilities-title'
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
          <Link
            href='/starter-kits'
            className='rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-medium hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
          >
            دیدن قالب‌های آماده
          </Link>
          <Link
            href='/compare/hambaft-vs-notion'
            className='rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-medium hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
          >
            مقایسهٔ هم‌بافت و Notion
          </Link>
        </div>
      </div>
      <div className='grid min-w-0 gap-4 md:grid-cols-3'>
        {capabilities.map((item) => (
          <article
            data-testid={`hambaft-capability-${item.id}`}
            key={item.id}
            className='min-w-0 rounded-2xl border border-border bg-white p-5 text-start sm:p-6'
          >
            <p className='text-sm font-semibold text-text-secondary'>{item.label}</p>
            <h3 className='text-style-h4 mt-2 font-bold text-text-primary'>{item.title}</h3>
            <p className='mt-3 text-sm leading-7 text-text-secondary'>{item.description}</p>
            <div className='mt-5 rounded-xl border border-border bg-gray-50 p-3'>
              <p className='text-xs font-medium text-text-secondary'>نمونهٔ نمایشی</p>
              <p className='mt-2 text-sm font-semibold text-text-primary'>{item.example[0]}</p>
              <ul className='mt-3 flex flex-wrap gap-2'>
                {item.example.slice(1).map((text) => (
                  <li className='rounded-full border border-border bg-white px-2.5 py-1 text-xs' key={text}>
                    {text}
                  </li>
                ))}
              </ul>
            </div>
            <details className='mt-4 border-t border-border pt-3'>
              <summary className='cursor-pointer rounded text-sm font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
                این کاربرد چطور کار می‌کند؟
              </summary>
              <p className='mt-2 text-sm leading-7 text-text-secondary'>{item.details}</p>
            </details>
            <Link
              href={item.href}
              className='min-h-9 mt-4 inline-flex items-center rounded text-sm font-semibold text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
            >
              جزئیات این بخش
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}
