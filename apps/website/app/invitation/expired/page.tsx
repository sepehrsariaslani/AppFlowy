import type { Metadata } from 'next';
import Link from 'next/link';

const upstreamDownload = 'https://appflowy.com/download';
const upstreamDiscord = 'https://discord.gg/9Q2xaN37tV';

export const metadata: Metadata = {
  title: 'پیوند دعوت منقضی شده است',
  robots: { index: false, follow: true },
  referrer: 'no-referrer',
};

const action = 'inline-flex min-h-11 items-center rounded font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2';

export default function ExpiredInvitationPage() {
  // Treat the old invite URL as presentation only. Its query cannot attest
  // to a user's identity, workspace membership, or the source of an image.
  return (
    <div lang='fa' dir='rtl' data-testid='hambaft-expired-invitation'
      className='mx-auto flex min-h-screen w-full max-w-[640px] flex-col justify-center px-4 py-10 sm:px-8'
    >
      <div className='rounded-2xl border border-border bg-white p-5 sm:p-8'>
        <h1 className='text-style-h1 font-bold text-text-primary'>پیوند دعوت منقضی شده است</h1>
        <p className='mt-3 text-base leading-8 text-text-secondary'>
          از کسی که دعوت را فرستاده بخواهید پیوند تازه‌ای بفرستد. این صفحه دعوت را تمدید نمی‌کند و عضویت در فضای کاری را تأیید نمی‌کند.
        </p>
        <Link href='/help#login' className={`mt-3 ${action}`}>راهنمای ورود و دسترسی هم‌بافت</Link>
        <section aria-labelledby='upstream-invitation-help-title' className='mt-5 border-t border-border pt-4'>
          <h2 id='upstream-invitation-help-title' className='font-semibold text-text-primary'>
            اگر دعوت برای <bdi lang='en' dir='ltr'>AppFlowy</bdi> بوده
          </h2>
          <div className='mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm'>
            <a href={upstreamDownload} referrerPolicy='no-referrer' className={action}>دانلود رسمی AppFlowy</a>
            <a href={upstreamDiscord} referrerPolicy='no-referrer' className={action}>دیسکورد AppFlowy</a>
          </div>
        </section>
      </div>
    </div>
  );
}
