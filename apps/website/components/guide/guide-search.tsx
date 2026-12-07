'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import type { GuideArticle } from '@/lib/hambaft-guide';

export default function GuideSearch({ articles }: { articles: GuideArticle[] }) {
  const [query, setQuery] = useState('');
  const visible = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('fa');
    if (!normalized) return articles;
    return articles.filter((article) =>
      `${article.title} ${article.category} ${article.summary} ${article.sections
        .flatMap((section) => [section.title, ...section.paragraphs, ...(section.steps ?? [])])
        .join(' ')}`
        .toLocaleLowerCase('fa')
        .includes(normalized)
    );
  }, [articles, query]);

  const categories = [...new Set(visible.map((article) => article.category))];

  return (
    <>
      <label htmlFor='guide-search' className='sr-only'>
        جست‌وجو در راهنما
      </label>
      <div className='mx-auto mt-8 flex max-w-2xl gap-2 rounded-xl border border-border bg-white p-2 focus-within:ring-2 focus-within:ring-blue-500'>
        <input
          id='guide-search'
          type='search'
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder='دنبال چه چیزی می‌گردید؟'
          className='min-h-11 min-w-0 flex-1 bg-transparent px-3 text-sm text-text-primary outline-none placeholder:text-text-secondary'
        />
        {query && (
          <button
            type='button'
            onClick={() => setQuery('')}
            className='min-h-11 rounded-lg px-3 text-sm text-text-secondary hover:bg-gray-50'
          >
            پاک‌کردن
          </button>
        )}
      </div>
      {visible.length === 0 ? (
        <p role='status' className='mt-8 rounded-xl border border-border p-6 text-center text-sm text-text-secondary'>
          مقاله‌ای با این عبارت پیدا نشد.
        </p>
      ) : (
        <div className='mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3'>
          {categories.map((category) => {
            const matches = visible.filter((article) => article.category === category);
            return (
              <section
                key={category}
                aria-labelledby={`guide-${category}`}
                className='rounded-2xl border border-border bg-white p-5 sm:p-6'
              >
                <h2 id={`guide-${category}`} className='text-lg font-bold text-text-primary'>
                  {category}
                </h2>
                <ul className='mt-3 divide-y divide-border'>
                  {matches.map((article) => (
                    <li key={article.slug}>
                      <Link
                        href={`/${article.slug}`}
                        className='block rounded py-3 focus-visible:outline focus-visible:outline-2'
                      >
                        <span className='font-medium text-text-primary'>{article.title}</span>
                        <span className='mt-1 block text-sm leading-6 text-text-secondary'>{article.summary}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
