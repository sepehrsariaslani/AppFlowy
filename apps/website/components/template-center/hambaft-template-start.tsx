import Link from 'next/link';

import { hambaftWorkspaceAction } from '@/lib/web-application';

export default function HambaftTemplateStart() {
  return (
    <div
      lang='fa'
      dir='rtl'
      className='mx-auto flex w-full max-w-[1160px] flex-col items-center gap-4 px-4 py-16 text-center'
    >
      <h2 className='text-style-h2 font-bold text-text-primary'>فضای کاری هم‌بافت را شروع کنید</h2>
      <p className='max-w-[640px] leading-8 text-text-secondary'>
        صفحه‌های کاری و همکاری تیم را در فضای کاری هم‌بافت مدیریت کنید.
      </p>
      <Link
        href={hambaftWorkspaceAction.href}
        className='min-h-11 hover:bg-primary/90 rounded-lg bg-primary px-5 py-3 font-medium text-primary-foreground transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
      >
        {hambaftWorkspaceAction.label}
      </Link>
    </div>
  );
}
