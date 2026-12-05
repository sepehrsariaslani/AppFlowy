import Link from 'next/link';

type DocumentKind = 'privacy' | 'terms';

const labels: Record<DocumentKind, { title: string; href: string }> = {
  privacy: { title: 'سیاست حریم خصوصی AppFlowy', href: '/privacy.docx' },
  terms: { title: 'شرایط استفادهٔ AppFlowy', href: '/terms.docx' },
};

export function UpstreamLegalNotice({ kind }: { kind: DocumentKind }) {
  const { title, href } = labels[kind];

  return (
    <aside lang='fa' dir='rtl' data-testid='upstream-legal-notice'
      aria-labelledby='upstream-legal-heading'
      className='mx-auto my-6 w-full max-w-[880px] rounded-xl border border-border bg-white p-4 text-start sm:p-6'
    >
      <h1 id='upstream-legal-heading' className='text-style-h4 font-bold text-text-primary'>{title}</h1>
      <p className='mt-2 text-sm leading-7 text-text-secondary'>
        سند انگلیسیِ زیر متعلق به AppFlowy است و سند حقوقی هم‌بافت نیست. برای وضعیت خرید و اشتراک هم‌بافت به صفحهٔ تعرفه‌های خود هم‌بافت بروید.
      </p>
      <div className='mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm'>
        <a download href={href} className='rounded font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
          دانلود اصل سند AppFlowy
        </a>
        <Link href='/plans' className='rounded font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
          وضعیت خرید و اشتراک هم‌بافت
        </Link>
      </div>
    </aside>
  );
}
