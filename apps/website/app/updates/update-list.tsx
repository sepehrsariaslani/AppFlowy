'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

const labels = {
  all: 'همه',
  web: 'برنامهٔ وب',
  installed: 'نسخهٔ نصبی',
  website: 'سایت فروش',
  console: 'کنسول مدیریتی',
} as const;
type Scope = keyof typeof labels;
export type UpdateEntry = {
  surface: Exclude<Scope, 'all'>;
  title: string;
  detail: string;
  href?: string;
};

export default function UpdateList({ entries }: { entries: readonly UpdateEntry[] }) {
  const [scope, setScope] = useState<Scope>('all');
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const scopes = (Object.keys(labels) as Scope[]).filter((item) => item === 'all' ||
    entries.some((entry) => entry.surface === item));
  const shown = scope === 'all' ? entries : entries.filter((entry) => entry.surface === scope);
  const count = new Intl.NumberFormat('fa-IR').format(shown.length);
  return (
    <>
      <div role='group' aria-label='فیلتر تازه‌ها بر اساس بخش' className='mt-4 flex flex-wrap gap-2'>
        {scopes.map((item) => (
          <button key={item} type='button' aria-pressed={scope === item} disabled={!ready} onClick={() => setScope(item)}
            className={`min-h-11 rounded-lg border border-border px-3 text-sm focus-visible:outline focus-visible:outline-2 ${scope === item ? 'bg-night-blue text-white' : 'bg-white text-text-primary'}`}>
            {labels[item]}
          </button>
        ))}
      </div>
      <p role='status' className='mt-3 text-sm text-text-secondary'>{count} تغییر</p>
      <ul className='mt-2 grid min-w-0 gap-3' data-testid='hambaft-update-list'>
        {shown.map(({ surface, title, detail, href }) => (
          <li key={title} className='min-w-0 rounded-xl border border-border bg-white p-4 sm:p-6'>
            <p className='text-xs font-medium text-text-secondary'>{labels[surface]}</p>
            <h3 className='mt-2 text-base font-bold text-text-primary'>{title}</h3>
            <p className='mt-2 text-sm leading-7 text-text-secondary'>{detail}</p>
            {href && <Link href={href} className='mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
              راهنمای زیرجدول پروژه
            </Link>}
          </li>
        ))}
      </ul>
    </>
  );
}
