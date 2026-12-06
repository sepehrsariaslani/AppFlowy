import Link from 'next/link';
import type { Metadata } from 'next';

import { isMarketingPreview } from '@/lib/hambaft-site-metadata';

const upstreamContact = 'https://appflowy.com/contact';
const title = 'راهنمای هم‌بافت و تماس با AppFlowy';
const description = 'مسیر راهنمای هم‌بافت و فرم تماس رسمی AppFlowy جدا هستند. این صفحه اطلاعاتی دریافت نمی‌کند.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: upstreamContact },
  robots: { index: false, follow: !isMarketingPreview },
  openGraph: { type: 'website', url: upstreamContact, title, description, siteName: 'AppFlowy' },
  twitter: { card: 'summary', title, description },
};

const action = 'inline-flex min-h-11 items-center font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2';

export default function LegacyContactPage() {
  return (
    <div lang='fa' dir='rtl' data-testid='appflowy-legacy-contact'
      className='mx-auto w-full max-w-[780px] px-4 pb-20 pt-28 sm:px-8 sm:pt-36'
    >
      <header>
        <h1 className='text-style-h1 font-bold text-text-primary'>راهنمای هم‌بافت و تماس با AppFlowy</h1>
        <p className='mt-4 text-base leading-8 text-text-secondary'>
          این نشانی قدیمی برای تماس با AppFlowy بوده است. اینجا اطلاعات تماس، نام شرکت یا ایمیل شما را نمی‌گیریم.
        </p>
      </header>
      <section aria-labelledby='hambaft-help-heading' className='mt-7 rounded-xl border border-border bg-white p-5 sm:p-6'>
        <h2 id='hambaft-help-heading' className='text-lg font-bold text-text-primary'>اگر دربارهٔ هم‌بافت سؤال دارید</h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          راهنمای ورود، پیگیری خطا و وضعیت تعرفه‌های هم‌بافت جداست. فرم تماس مستقیم هم‌بافت فعلاً فعال نیست.
        </p>
        <div className='mt-2 flex flex-wrap gap-x-5 gap-y-1'>
          <Link href='/help/contact' className={action}>راهنمای هم‌بافت</Link>
          <Link href='/plans' className={action}>وضعیت تعرفه‌های هم‌بافت</Link>
        </div>
      </section>
      <section aria-labelledby='appflowy-contact-heading'
        className='mt-4 rounded-xl border border-border bg-gray-50 p-5 sm:p-6'
      >
        <h2 id='appflowy-contact-heading' className='text-lg font-bold text-text-primary'>تماس با پروژهٔ اصلی AppFlowy</h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          فرم رسمی AppFlowy در سایت خود آن پروژه است. از این فرم برای پرسش دربارهٔ هم‌بافت استفاده نکنید.
        </p>
        <a href={upstreamContact} className={`mt-2 ${action}`}>رفتن به فرم رسمی AppFlowy</a>
      </section>
    </div>
  );
}
