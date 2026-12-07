'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';

import { normalizePersianSearch } from '@/lib/normalize-persian-search';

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
  link?: { href: string; label: string };
};

export default function UpdateList({ entries }: { entries: readonly UpdateEntry[] }) {
  const inputId = useId();
  const resultId = useId();
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<Scope>('all');
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const scopes = (Object.keys(labels) as Scope[]).filter((item) => item === 'all' ||
    entries.some((entry) => entry.surface === item));
  const terms = normalizePersianSearch(query).split(' ').filter(Boolean);
  const shown = entries.filter(({ surface, title, detail }) => {
    if (scope !== 'all' && surface !== scope) return false;
    const text = normalizePersianSearch(`${title} ${detail}`);
    return terms.every((term) => text.includes(term));
  });
  const count = new Intl.NumberFormat('fa-IR').format(shown.length);
  return (
    <>
      <label htmlFor={inputId} className='mt-4 block text-sm font-semibold text-text-primary'>
        جست‌وجو در تازه‌ها
      </label>
      <div className='mt-2 flex max-w-lg flex-wrap items-center gap-2'>
        <input ref={search} id={inputId} type='search' dir='auto' value={query} maxLength={80}
          disabled={!ready} aria-controls={resultId} aria-keyshortcuts='Escape'
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.defaultPrevented || event.nativeEvent.isComposing || event.key !== 'Escape' || !query) return;
            event.preventDefault();
            setQuery('');
          }}
          className='min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-white px-3 text-sm text-text-primary focus-visible:outline focus-visible:outline-2'
        />
        {query && (
          <button type='button' onClick={() => { setQuery(''); search.current?.focus(); }}
            className='min-h-11 rounded-lg px-2 text-sm underline focus-visible:outline focus-visible:outline-2'>
            پاک‌کردن جست‌وجو
          </button>
        )}
      </div>
      <div role='group' aria-label='فیلتر تازه‌ها بر اساس بخش' className='mt-4 flex flex-wrap gap-2'>
        {scopes.map((item) => (
          <button key={item} type='button' aria-pressed={scope === item} disabled={!ready} onClick={() => setScope(item)}
            className={`min-h-11 rounded-lg border border-border px-3 text-sm focus-visible:outline focus-visible:outline-2 ${scope === item ? 'bg-night-blue text-white' : 'bg-white text-text-primary'}`}>
            {labels[item]}
          </button>
        ))}
      </div>
      <p role='status' className='mt-3 text-sm text-text-secondary'>
        {shown.length ? `${count} تغییر` : 'تغییری با این جست‌وجو در بخش انتخاب‌شده پیدا نشد.'}
      </p>
      <ul id={resultId} className='mt-2 grid min-w-0 gap-3' data-testid='hambaft-update-list'>
        {shown.map(({ surface, title, detail, link }) => (
          <li key={title} className='min-w-0 rounded-xl border border-border bg-white p-4 sm:p-6'>
            <p className='text-xs font-medium text-text-secondary'>{labels[surface]}</p>
            <h3 className='mt-2 text-base font-bold text-text-primary'>{title}</h3>
            <p className='mt-2 text-sm leading-7 text-text-secondary'>{detail}</p>
            {link && <Link href={link.href} className='mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
              {link.label}
            </Link>}
          </li>
        ))}
      </ul>
    </>
  );
}
