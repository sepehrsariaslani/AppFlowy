'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { getHambaftPlanPrice, type HambaftBillingCycle } from '@/lib/hambaft-pricing';
import { hambaftWorkspaceAction } from '@/lib/web-application';

const plans = [
  {
    id: 'free',
    name: 'رایگان',
    audience: 'برای شروع و سنجیدن جریان کاری تیم',
    description: 'بدون پرداخت، نسخهٔ فعلی هم‌بافت را بررسی کنید.',
  },
  {
    id: 'plus',
    name: 'پلاس',
    audience: 'برای استفادهٔ فردی و تیم‌های کوچک',
    description: 'قیمت سرانه با پرداخت ماهانه یا سالانه.',
  },
  {
    id: 'business',
    name: 'تجاری',
    audience: 'برای تیم‌های در حال رشد',
    description: 'قیمت سرانه با پرداخت ماهانه یا سالانه.',
    featured: true,
  },
  {
    id: 'enterprise',
    name: 'سازمانی',
    audience: 'برای نیازهای سازمانی و توافق‌های اختصاصی',
    description: 'قیمت و شرایط سازمانی هنوز منتشر نشده است.',
  },
] as const;

function formatRial(value: number) {
  return new Intl.NumberFormat('fa-IR').format(value);
}

export default function HambaftPricingCards() {
  const [cycle, setCycle] = useState<HambaftBillingCycle>('yearly');
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => setHydrated(true), []);

  return (
    <div data-testid='hambaft-pricing-cards' data-hydrated={hydrated}>
      <fieldset className='mx-auto mb-7 flex w-fit flex-wrap justify-center gap-1 rounded-xl border border-border bg-gray-50 p-1'>
        <legend className='sr-only'>دورهٔ پرداخت</legend>
        <button
          type='button'
          aria-pressed={cycle === 'yearly'}
          data-testid='hambaft-billing-yearly'
          onClick={() => setCycle('yearly')}
          className={`min-h-11 rounded-lg px-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2 ${
            cycle === 'yearly' ? 'bg-white text-text-primary shadow-sm' : 'text-text-secondary'
          }`}
        >
          سالانه
        </button>
        <button
          type='button'
          aria-pressed={cycle === 'monthly'}
          data-testid='hambaft-billing-monthly'
          onClick={() => setCycle('monthly')}
          className={`min-h-11 rounded-lg px-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2 ${
            cycle === 'monthly' ? 'bg-white text-text-primary shadow-sm' : 'text-text-secondary'
          }`}
        >
          ماهانه
        </button>
      </fieldset>

      <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
        {plans.map((plan) => {
          const paid = plan.id === 'plus' || plan.id === 'business';
          const enterprise = plan.id === 'enterprise';
          const price = plan.id === 'plus' || plan.id === 'business' ? getHambaftPlanPrice(plan.id, cycle) : null;

          return (
            <article
              key={plan.id}
              data-testid={`hambaft-plan-card-${plan.id}`}
              className={`flex min-w-0 flex-col rounded-2xl border p-5 ${
                'featured' in plan && plan.featured ? 'border-text-primary bg-gray-50' : 'border-border bg-white'
              }`}
            >
              <div>
                <h3 className='text-lg font-bold text-text-primary'>{plan.name}</h3>
                <p className='min-h-12 mt-2 text-sm font-medium leading-6 text-text-primary'>{plan.audience}</p>
                <p className='min-h-14 mt-2 text-sm leading-6 text-text-secondary'>{plan.description}</p>
              </div>

              <div className='mt-5 min-h-[112px] border-y border-border py-4'>
                {price ? (
                  <>
                    <p className='text-2xl font-bold text-text-primary' data-testid={`hambaft-plan-price-${plan.id}`}>
                      {formatRial(price.monthlyRial)} <span className='text-sm font-medium'>ریال</span>
                    </p>
                    <p className='mt-1 text-xs text-text-secondary'>
                      به‌ازای هر نفر در ماه، پرداخت {cycle === 'yearly' ? 'سالانه' : 'ماهانه'}
                    </p>
                    {cycle === 'yearly' && (
                      <p
                        className='mt-2 text-xs leading-5 text-text-secondary'
                        data-testid={`hambaft-plan-total-${plan.id}`}
                      >
                        مبلغ یک‌سال: {formatRial(price.totalRial)} ریال
                      </p>
                    )}
                  </>
                ) : enterprise ? (
                  <p className='text-xl font-bold text-text-primary'>قیمت توافقی</p>
                ) : (
                  <p className='text-2xl font-bold text-text-primary'>رایگان</p>
                )}
              </div>

              <div className='mt-4 flex flex-1 flex-col justify-end'>
                {plan.id === 'free' ? (
                  <Link
                    href={hambaftWorkspaceAction.href}
                    data-testid='hambaft-plans-workspace'
                    className='min-h-11 inline-flex items-center justify-center rounded-lg bg-night-blue px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-night-blue/90 focus-visible:outline focus-visible:outline-2'
                  >
                    شروع با هم‌بافت
                  </Link>
                ) : (
                  <button
                    type='button'
                    disabled
                    data-testid={`hambaft-plan-unavailable-${plan.id}`}
                    className='min-h-11 inline-flex cursor-not-allowed items-center justify-center rounded-lg border border-border px-4 py-2.5 text-center text-sm font-semibold text-text-secondary opacity-80'
                  >
                    {enterprise ? 'درخواست فروش به‌زودی' : 'پرداخت زرین‌پال به‌زودی'}
                  </button>
                )}
                {paid && (
                  <p className='mt-2 text-center text-xs leading-5 text-text-secondary'>
                    پرداخت و فعال‌سازی پلن هنوز آماده نیست.
                  </p>
                )}
                {enterprise && (
                  <p className='mt-2 text-center text-xs leading-5 text-text-secondary'>
                    مسیر تماس سازمانی هنوز تنظیم نشده است.
                  </p>
                )}
                {plan.id === 'free' && (
                  <Link
                    href='/starter-kits'
                    data-testid='hambaft-plans-starters'
                    className='min-h-9 mt-3 inline-flex items-center justify-center rounded text-sm font-medium text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
                  >
                    دریافت فایل‌های نمونهٔ رایگان
                  </Link>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
