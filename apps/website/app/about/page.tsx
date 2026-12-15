import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';

const path = '/about';
const title = 'دربارهٔ هم‌بافت | Hambaft';
const description = 'هم‌بافت فضای کاری فارسی برای مدیریت پروژه، کارها و مستندات تیم است.';
export const metadata = hambaftPageMetadata(path, title, description);

const sections = [
  {
    heading: 'برای چه کاری ساخته می‌شود؟',
    content: 'برای تیمی که می‌خواهد درخواست‌ها، کارهای در جریان و مستندات پروژه را کنار هم داشته باشد، نه در چند فایل و پیام جدا.',
  },
  {
    heading: 'چرا فارسی و راست‌چین؟',
    content: 'پروژه، جدول و راهنما باید به زبان تیم قابل استفاده باشند. فارسی و راست‌چین بودن بخشی از طراحی هم‌بافت‌اند، نه فقط ترجمهٔ صفحهٔ فروش.',
  },
];

const button = 'inline-flex min-h-11 items-center rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

export default function HambaftAbout() {
  return (
    <div lang='fa' dir='rtl' data-testid='hambaft-about'
      className='mx-auto w-full max-w-[1040px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'>
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, description)} />
      <header className='max-w-[700px]'>
        <h1 className='text-style-h1 font-bold text-text-primary'>دربارهٔ هم‌بافت</h1>
        <p className='mt-4 text-base leading-8 text-text-secondary'>
          هدف هم‌بافت این است که برای پیدا کردن وضعیت کار، مسئول و مستنداتش مجبور نباشید بین چند ابزار جابه‌جا شوید.
        </p>
      </header>
      <div className='mt-8 grid gap-4 md:grid-cols-2'>
        {sections.map(({ heading, content }) => (
          <section key={heading} className='rounded-2xl border border-border bg-white p-5 sm:p-7'>
            <h2 className='text-lg font-bold text-text-primary'>{heading}</h2>
            <p className='mt-3 text-sm leading-7 text-text-secondary'>{content}</p>
          </section>
        ))}
      </div>
      <section aria-labelledby='hambaft-principles-title' className='mt-5 rounded-2xl border border-border bg-white p-5 sm:p-7'>
        <h2 id='hambaft-principles-title' className='text-lg font-bold text-text-primary'>محصول هم‌بافت</h2>
        <p className='mt-3 max-w-[660px] text-sm leading-7 text-text-secondary'>
          هم‌بافت با نام، نشان و تجربهٔ فارسی خودش عرضه می‌شود. داده‌ها و قابلیت‌های فعال همان‌هایی هستند که در راهنما و نسخهٔ در دسترس محصول توضیح داده شده‌اند.
        </p>
        <a href='https://docs.hambaft.ir/'
          className='mt-4 inline-flex rounded text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
          خواندن مستندات هم‌بافت
        </a>
      </section>
      <section aria-labelledby='hambaft-upstream-title' className='mt-5 rounded-2xl border border-border bg-white p-5 sm:p-7'>
        <h2 id='hambaft-upstream-title' className='text-lg font-bold text-text-primary'>نسبت هم‌بافت با AppFlowy</h2>
        <p className='mt-3 max-w-[660px] text-sm leading-7 text-text-secondary'>
          هم‌بافت بر پایهٔ پروژهٔ AppFlowy توسعه یافته است. معرفی تیم، سرمایه‌گذاران و سرویس‌های AppFlowy مربوط به همان پروژه است، نه هم‌بافت.
        </p>
        <a href='https://github.com/AppFlowy-IO/AppFlowy' target='_blank' rel='noopener noreferrer'
          className='mt-4 inline-flex rounded text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
          دیدن پروژهٔ AppFlowy در گیت‌هاب
        </a>
      </section>
      <nav aria-label='شروع با هم‌بافت' className='mt-6 flex flex-wrap gap-3'>
        <a href='/use-cases/project-management' className={`${button} bg-black text-white`}>دیدن نمونهٔ مدیریت پروژه</a>
        <a href='/help' className={`${button} border border-border text-text-primary`}>راهنمای هم‌بافت</a>
      </nav>
    </div>
  );
}
