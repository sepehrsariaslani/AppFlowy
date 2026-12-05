import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';
import Link from 'next/link';

import { hambaftWorkspaceAction } from '@/lib/web-application';

const title = 'تعرفه‌ها و اشتراک هم‌بافت | Hambaft';
const description = 'وضعیت تعرفه‌ها، اشتراک و خرید هم‌بافت را ببینید و با امکانات فضای کار آشنا شوید.';

export const metadata = hambaftPageMetadata('/plans', title, description);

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
        <Link href={hambaftWorkspaceAction.href}
          className='mt-6 inline-flex rounded-lg bg-night-blue px-4 py-2.5 text-sm font-medium text-white hover:bg-night-blue/90 focus-visible:outline focus-visible:outline-2'
          data-testid='hambaft-plans-workspace'
        >
          {hambaftWorkspaceAction.label}
        </Link>
      </div>
      <section aria-labelledby='hambaft-purchase-status' data-testid='hambaft-purchase-status'
        className='mt-6 rounded-xl border border-border bg-gray-50 p-4 text-sm leading-7 text-text-secondary sm:p-5'
      >
        <h2 id='hambaft-purchase-status' className='text-style-h4 font-bold text-text-primary'>پیش از خرید چه چیزهایی اعلام می‌شود؟</h2>
        <p className='mt-2'>
          شرایط خرید و اشتراک هم‌بافت در این سایت هنوز منتشر نشده است. هنگام فعال شدن خرید، مبلغ، دورهٔ اشتراک و شرایط تمدید و لغو باید در مسیر خرید هم‌بافت مشخص باشند. اسناد AppFlowy در پاورقی جای این اطلاعات را نمی‌گیرند.
        </p>
      </section>
      <section aria-labelledby='hambaft-plans-faq' className='mt-9'>
        <h2 id='hambaft-plans-faq' className='text-style-h4 font-bold text-text-primary'>پرسش‌های متداول</h2>
        <details className='mt-4 rounded-xl border border-border bg-white p-4'>
          <summary className='cursor-pointer rounded text-sm font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
            قیمت‌های AppFlowy برای هم‌بافت هم معتبرند؟
          </summary>
          <p className='mt-3 text-sm leading-7 text-text-secondary'>
            نه. تعرفه‌ها و اشتراک‌های AppFlowy مربوط به خدمات خود آن است و به حساب هم‌بافت منتقل نمی‌شود.
          </p>
        </details>
      </section>
    </section>
  );
}
