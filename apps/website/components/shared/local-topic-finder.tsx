'use client';

import { useEffect, useId, useRef, useState } from 'react';

import { normalizePersianSearch } from '@/lib/normalize-persian-search';

export type LocalTopic = { id: string; label: string; terms: string };

type FinderLabels = {
  title: string;
  placeholder: string;
  results: string;
  empty: string;
  count: string;
  clear: string;
};

const directions = new Intl.NumberFormat('fa-IR');


export default function LocalTopicFinder({ topics, labels, testId }: {
  topics: readonly LocalTopic[];
  labels: FinderLabels;
  testId: string;
}) {
  const id = useId();
  const resultId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => { setReady(true); }, []);
  const terms = normalizePersianSearch(query).split(' ').filter(Boolean);
  const results = terms.length === 0 ? [] : topics.filter((topic) => {
    const label = normalizePersianSearch(`${topic.label} ${topic.terms}`);
    return terms.every((term) => label.includes(term));
  });

  return (
    <section aria-labelledby={id} data-testid={testId}
      className='mb-6 min-w-0 rounded-2xl border border-border bg-gray-50 p-4 sm:p-6'
    >
      <label id={id} htmlFor={`${id}-field`} className='block text-sm font-semibold text-text-primary'>
        {labels.title}
      </label>
      <div className='mt-2 flex min-w-0 flex-wrap items-center gap-2'>
        <input id={`${id}-field`} ref={inputRef} type='search' dir='auto'
          aria-controls={resultId} disabled={!ready} maxLength={80} value={query}
          aria-keyshortcuts='Escape'
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.defaultPrevented || event.nativeEvent.isComposing || event.key !== 'Escape' || !query) return;
            event.preventDefault();
            setQuery('');
          }}
          placeholder={labels.placeholder}
          className='min-w-0 flex-1 basis-52 rounded-lg border border-border bg-white px-3 py-2 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 disabled:opacity-60'
        />
        {query && (
          <button type='button' onClick={() => { setQuery(''); inputRef.current?.focus(); }}
            className='rounded-lg px-3 py-2 text-sm font-medium text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
          >{labels.clear}</button>
        )}
      </div>
      <div id={resultId}>
        <p role='status' className='mt-2 text-sm leading-7 text-text-secondary'>
          {terms.length > 0 && (results.length === 0
            ? labels.empty
            : labels.count.replace('{count}', directions.format(results.length)))}
        </p>
        {results.length > 0 && (
          <ul className='mt-2 grid gap-2 text-sm' aria-label={labels.results}>
            {results.map(({ id, label }) => (
              <li key={id}>
                <a href={`#${id}`} className='inline-block rounded font-medium text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
                  {label}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
