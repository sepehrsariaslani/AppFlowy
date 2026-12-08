'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

type FeatureStatus = 'موجود/معادل در کد' | 'ناتمام یا فقط بخشی' | 'غایب از این checkout' | 'خارج از دامنهٔ مستقیم اپ';
type FeatureStatusFilter = 'همه' | FeatureStatus;
export type FeatureCoverage = { nameEn: string; nameFa: string; letter: string; status: FeatureStatus };

const statusDetails: { id: FeatureStatus; label: string; meaning: string }[] = [
  {
    id: 'موجود/معادل در کد',
    label: 'موجود یا معادل',
    meaning: 'رفتار هم‌پوشان در کد شاخه دیده شده؛ دامنه و کیفیت اجرا ممکن است با Notion تفاوت داشته باشد.',
  },
  {
    id: 'ناتمام یا فقط بخشی',
    label: 'جزئی یا ناتمام',
    meaning: 'بخشی از رفتار وجود دارد، اما پیاده‌سازی، دسترسی، سرویس یا بررسی لازم هنوز کامل نیست.',
  },
  {
    id: 'غایب از این checkout',
    label: 'در شاخهٔ بررسی‌شده نیست',
    meaning: 'در کد شاخهٔ بررسی‌شده، پیاده‌سازی متناظر پیدا نشده است.',
  },
  {
    id: 'خارج از دامنهٔ مستقیم اپ',
    label: 'بیرون از دامنهٔ اپ',
    meaning: 'این مورد مستقیماً قابلیت خود اپ نیست یا به سرویس و محصول جداگانه‌ای تعلق دارد.',
  },
];

const normalize = (value: string) =>
  value
    .normalize('NFKC')
    .replace(/[ي]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .replace(/[۰-۹٠-٩]/g, (digit) =>
      String(digit.charCodeAt(0) >= 0x6f0 ? digit.charCodeAt(0) - 0x6f0 : digit.charCodeAt(0) - 0x660)
    )
    .replace(/\p{M}/gu, '')
    .replace(/\u0640/g, '')
    .replace(/[\u200c\u200e\u200f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('fa');

const toPersianNumber = (value: number) => value.toLocaleString('fa-IR');

export default function HambaftFeatureDirectory({
  features,
  statusCounts,
}: {
  features: FeatureCoverage[];
  statusCounts: Record<FeatureStatus, number>;
}) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<FeatureStatusFilter>('همه');
  const normalizedQuery = normalize(query);

  const visibleFeatures = useMemo(
    () =>
      features.filter((feature) => {
        if (statusFilter !== 'همه' && feature.status !== statusFilter) return false;
        if (!normalizedQuery) return true;
        return normalize(`${feature.nameFa} ${feature.nameEn} ${feature.status}`).includes(normalizedQuery);
      }),
    [features, normalizedQuery, statusFilter]
  );

  const groupedFeatures = useMemo(() => {
    const groups = new Map<string, FeatureCoverage[]>();

    visibleFeatures.forEach((feature) => groups.set(feature.letter, [...(groups.get(feature.letter) ?? []), feature]));
    return [...groups.entries()];
  }, [visibleFeatures]);

  const availableLetters = new Set(groupedFeatures.map(([letter]) => letter));

  return (
    <section aria-label='جست‌وجو در فهرست قابلیت‌ها' className='mt-10' data-testid='hambaft-feature-directory'>
      <div className='rounded-2xl border border-border bg-white p-4 sm:p-6'>
        <label htmlFor='hambaft-feature-search' className='text-sm font-semibold text-text-primary'>
          جست‌وجوی قابلیت
        </label>
        <div className='mt-2 flex flex-wrap gap-2 sm:flex-nowrap'>
          <input
            id='hambaft-feature-search'
            data-testid='hambaft-feature-search'
            type='search'
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder='نام فارسی یا انگلیسی را بنویسید'
            className='min-h-11 w-full rounded-lg border border-border bg-white px-3 text-sm text-text-primary outline-none placeholder:text-text-tertiary focus-visible:ring-2 focus-visible:ring-primary sm:flex-1'
          />
          {query && (
            <button
              type='button'
              onClick={() => setQuery('')}
              className='min-h-11 rounded-lg border border-border px-4 text-sm font-medium text-text-secondary hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
            >
              پاک‌کردن جست‌وجو
            </button>
          )}
        </div>

        <fieldset className='mt-5'>
          <legend className='text-xs font-semibold text-text-secondary'>نمایش بر اساس وضعیت</legend>
          <div className='mt-2 flex flex-wrap gap-2'>
            {(['همه', ...statusDetails.map(({ id }) => id)] as FeatureStatusFilter[]).map((filter) => {
              const label = filter === 'همه' ? 'همهٔ موارد' : statusDetails.find(({ id }) => id === filter)?.label;
              const count = filter === 'همه' ? features.length : statusCounts[filter];
              const selected = statusFilter === filter;

              return (
                <button
                  key={filter}
                  type='button'
                  aria-pressed={selected}
                  onClick={() => setStatusFilter(filter)}
                  className={`min-h-10 rounded-lg border px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 ${
                    selected
                      ? 'border-text-primary bg-gray-50 font-semibold text-text-primary'
                      : 'border-border bg-white text-text-secondary hover:bg-gray-50'
                  }`}
                >
                  {label} <span className='ms-1 text-xs'>{toPersianNumber(count)}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <ul className='mt-5 grid gap-2 border-t border-border pt-4 sm:grid-cols-2' aria-label='معنی وضعیت‌ها'>
          {statusDetails.map((status) => (
            <li key={status.id} className='text-xs leading-6 text-text-secondary'>
              <span className='font-semibold text-text-primary'>{status.label}:</span> {status.meaning}
            </li>
          ))}
        </ul>

        <p
          className='mt-4 text-sm text-text-secondary'
          role='status'
          aria-live='polite'
          data-testid='hambaft-feature-count'
        >
          {toPersianNumber(visibleFeatures.length)} قابلیت از {toPersianNumber(features.length)} مورد
        </p>
      </div>

      {!visibleFeatures.length ? (
        <div
          className='mt-5 rounded-xl border border-border bg-gray-50 p-8 text-center'
          data-testid='hambaft-feature-empty'
        >
          <h2 className='text-base font-semibold text-text-primary'>قابلیتی با این مشخصات پیدا نشد</h2>
          <p className='mt-2 text-sm text-text-secondary'>عبارت جست‌وجو یا فیلتر وضعیت را تغییر دهید.</p>
        </div>
      ) : (
        <>
          <nav aria-label='پرش به حرف انگلیسی' className='mt-5 flex gap-1 overflow-x-auto pb-2'>
            {'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((letter) =>
              availableLetters.has(letter) ? (
                <a
                  key={letter}
                  href={`#feature-letter-${letter}`}
                  className='min-w-9 inline-flex h-9 shrink-0 items-center justify-center rounded-md border border-border px-2 text-xs font-medium text-text-primary hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
                >
                  {letter}
                </a>
              ) : (
                <span
                  key={letter}
                  aria-hidden='true'
                  className='min-w-9 inline-flex h-9 shrink-0 items-center justify-center rounded-md border border-transparent px-2 text-xs font-medium text-text-tertiary'
                >
                  {letter}
                </span>
              )
            )}
          </nav>

          <div className='mt-3 space-y-8'>
            {groupedFeatures.map(([letter, items]) => (
              <section key={letter} id={`feature-letter-${letter}`} aria-labelledby={`feature-heading-${letter}`}>
                <div className='mb-3 flex items-center gap-3 border-b border-border pb-2'>
                  <h2 id={`feature-heading-${letter}`} className='text-style-h3 font-bold text-text-primary'>
                    {letter}
                  </h2>
                  <span className='text-xs text-text-secondary'>{toPersianNumber(items.length)} مورد</span>
                </div>
                <ul className='grid gap-2 sm:grid-cols-2'>
                  {items.map((feature) => {
                    const status = statusDetails.find(({ id }) => id === feature.status)!;

                    return (
                      <li key={feature.nameEn}>
                        <article
                          data-testid='hambaft-feature-card'
                          className='h-full rounded-xl border border-border bg-white p-4 transition-colors hover:bg-gray-50'
                        >
                          <div className='flex flex-wrap items-start justify-between gap-2'>
                            <h3 className='text-sm font-semibold leading-6 text-text-primary'>{feature.nameFa}</h3>
                            <span className='shrink-0 rounded-md border border-border bg-gray-50 px-2 py-1 text-[11px] leading-5 text-text-secondary'>
                              {status.label}
                            </span>
                          </div>
                          <p className='mt-2 text-xs leading-5 text-text-tertiary' lang='en' dir='ltr'>
                            {feature.nameEn}
                          </p>
                        </article>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}

      <div className='mt-12 flex flex-wrap gap-3 border-t border-border pt-7'>
        <Link
          href='/product'
          className='min-h-11 inline-flex items-center rounded-lg border border-border bg-white px-4 py-2 text-sm font-semibold text-text-primary hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
        >
          امکانات توضیح‌داده‌شدهٔ هم‌بافت
        </Link>
        <Link
          href='/plans'
          className='min-h-11 inline-flex items-center rounded-lg bg-night-blue px-4 py-2 text-sm font-semibold text-white hover:bg-night-blue/90 focus-visible:outline focus-visible:outline-2'
        >
          دیدن تعرفه‌ها
        </Link>
      </div>
    </section>
  );
}
