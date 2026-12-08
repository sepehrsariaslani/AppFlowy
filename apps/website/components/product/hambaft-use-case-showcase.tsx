import Link from 'next/link';

import { hambaftUseCases } from '@/lib/hambaft-use-cases';

const featuredIds = ['project-management', 'content-planning', 'sales-invoice'] as const;
const featuredUseCases = featuredIds.map((id) => hambaftUseCases.find((item) => item.id === id)!);

export default function HambaftUseCaseShowcase() {
  return (
    <section
      lang='fa'
      dir='rtl'
      id='hambaft-use-cases'
      aria-labelledby='hambaft-use-cases-title'
      data-testid='hambaft-home-use-cases'
      className='mx-auto w-full max-w-[1320px] px-4 py-10 sm:px-7 md:py-16'
    >
      <div className='mb-8 flex flex-wrap items-end justify-between gap-5'>
        <div className='max-w-[680px]'>
          <p className='text-sm font-semibold text-text-secondary'>نمونه‌های کاربردی</p>
          <h2 id='hambaft-use-cases-title' className='text-style-h2 mt-2 font-bold text-text-primary'>
            کارهای هر روز تیم را کنار هم پیش ببرید
          </h2>
          <p className='mt-3 text-base leading-7 text-text-secondary'>
            این مثال‌ها مسیرهای شروع‌اند، نه داستان مشتری یا گزارش استفادهٔ واقعی.
          </p>
        </div>
        <Link
          href='/use-cases'
          data-testid='hambaft-home-all-use-cases'
          className='min-h-11 inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-medium hover:bg-muted focus-visible:outline focus-visible:outline-2'
        >
          دیدن همهٔ کاربردها
          <span aria-hidden='true'>←</span>
        </Link>
      </div>
      <ul className='grid min-w-0 gap-4 md:grid-cols-3'>
        {featuredUseCases.map(({ id, href, label, question, description }) => (
          <li key={id} className='min-w-0'>
            <article
              data-testid={`hambaft-home-use-case-${id}`}
              className='flex h-full min-w-0 flex-col rounded-2xl border border-border bg-card p-5 text-start sm:p-6'
            >
              <p className='text-sm font-semibold text-text-secondary'>{label}</p>
              <h3 className='text-style-h4 mt-4 rounded-xl bg-muted p-4 font-bold leading-7 text-text-primary'>
                {question}
              </h3>
              <p className='mt-4 text-sm leading-7 text-text-secondary'>{description}</p>
              <Link
                href={href}
                className='min-h-11 mt-auto inline-flex items-center gap-2 pt-4 text-sm font-semibold text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
              >
                دیدن نمونهٔ {label}
                <span aria-hidden='true'>←</span>
              </Link>
            </article>
          </li>
        ))}
      </ul>
    </section>
  );
}
