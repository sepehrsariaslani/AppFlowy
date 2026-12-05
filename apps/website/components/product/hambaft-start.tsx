import Link from 'next/link';

import HambaftWordmark from '@/components/layout/hambaft-wordmark';
import { hambaftWorkspaceAction, hambaftWorkspaceUrl } from '@/lib/web-application';

export default function HambaftStart() {
  return (
    <section lang='fa' dir='rtl' aria-labelledby='hambaft-start-title' data-testid='hambaft-start'
      className='mx-auto my-12 w-[calc(100%-2rem)] max-w-[1120px] rounded-2xl border border-border bg-white px-5 py-10 sm:px-10'
    >
      <div className='mx-auto max-w-[620px] text-center'>
        <HambaftWordmark />
        <h2 id='hambaft-start-title' className='mt-4 text-style-h2 font-bold text-text-primary'>
          با یک پروژهٔ واقعی شروع کنید
        </h2>
        <p className='mt-3 text-base leading-7 text-text-secondary'>
          یک قالب را ببینید و بررسی کنید چطور می‌توانید کارها، موعدها و یادداشت‌های تیم را یک‌جا نگه دارید.
        </p>
        <div className='mt-6 flex flex-wrap justify-center gap-3'>
          <Link href='/starter-kits' className='rounded-lg bg-night-blue px-4 py-2.5 text-sm font-medium text-white hover:bg-night-blue/90 focus-visible:outline focus-visible:outline-2'>
            دیدن قالب‌ها
          </Link>
          <Link href={hambaftWorkspaceAction.href} data-testid='hambaft-bottom-workspace'
            className='rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-text-primary hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
          >
            {hambaftWorkspaceAction.label}
          </Link>
        </div>
        {!hambaftWorkspaceUrl && (
          <p className='mt-4 text-sm text-text-secondary'>لینک مستقیم ورود به هم‌بافت هنوز در این سایت فعال نشده است.</p>
        )}
      </div>
    </section>
  );
}
