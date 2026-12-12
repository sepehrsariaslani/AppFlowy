import Link from 'next/link';
import { hambaftSiteOrigin } from '@/lib/hambaft-site-metadata';

export default function UpstreamCatalogNotice({ type = 'index' }: { type?: 'index' | 'category' | 'template' }) {
  if (hambaftSiteOrigin) {
    return (
      <aside
        lang='fa'
        dir='rtl'
        data-testid='hambaft-template-catalog-notice'
        className='mx-auto w-full max-w-[1160px] rounded-xl border border-border bg-gray-50 p-4 text-start md:p-5'
      >
        <h2 className='font-semibold text-text-primary'>قالب‌های هم‌بافت</h2>
        <p className='mt-1 text-sm leading-7 text-text-secondary'>
          قالب‌ها را ببینید، پیش‌نمایش بگیرید و با انتخاب «استفاده از این قالب» یک نسخه در فضای کاری خود بسازید.
        </p>
        <div className='mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm'>
          <Link href='/starter-kits' className='font-medium underline underline-offset-4'>
            فایل‌های شروع هم‌بافت
          </Link>
          <a href='https://appflowy.com/templates' className='font-medium underline underline-offset-4'>
            کاتالوگ رسمی قالب‌های AppFlowy
          </a>
        </div>
      </aside>
    );
  }

  const subject = type === 'template' ? 'این قالب در کاتالوگ' : 'این فهرست، کاتالوگ قالب‌های';
  const suffix = type === 'template' ? ' منتشر شده است' : ' است';

  return (
    <aside
      lang='fa'
      dir='rtl'
      data-testid='upstream-template-catalog-notice'
      aria-labelledby='upstream-template-catalog-title'
      className='mx-auto w-full max-w-[1160px] rounded-xl border border-border bg-gray-50 p-4 text-start md:p-5'
    >
      <h2 id='upstream-template-catalog-title' className='font-semibold text-text-primary'>
        {subject}{' '}
        <bdi lang='en' dir='ltr'>
          AppFlowy
        </bdi>
        {suffix}
      </h2>
      <p className='mt-1 text-sm leading-7 text-text-secondary'>
        {type === 'template'
          ? 'دکمهٔ استفاده از این قالب شما را به محل انتشار آن در AppFlowy می‌برد. فایل‌های فارسی هم‌بافت جداگانه ارائه می‌شوند.'
          : 'قالب‌ها و دسته‌بندی‌های پایین مربوط به پروژهٔ اصلی‌اند. فایل‌های فارسی هم‌بافت را جداگانه می‌توانید ببینید و دریافت کنید.'}
      </p>
      <div className='mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm'>
        <Link href='/starter-kits' className='font-medium underline underline-offset-4'>
          قالب‌های شروع هم‌بافت
        </Link>
        <a href='https://appflowy.com/templates' className='font-medium underline underline-offset-4'>
          کاتالوگ رسمی AppFlowy
        </a>
      </div>
    </aside>
  );
}
