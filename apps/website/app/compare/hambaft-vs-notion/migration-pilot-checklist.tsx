'use client';

import { useEffect, useState } from 'react';

const storageKey = 'hambaft:csv-migration-pilot:v1';
const number = new Intl.NumberFormat('fa-IR');
type Step = { id: string; title: string; text: string };

export default function MigrationPilotChecklist({ steps }: { steps: readonly Step[] }) {
  const [completed, setCompleted] = useState<string[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(window.sessionStorage.getItem(storageKey) ?? '[]');

      if (Array.isArray(saved)) {
        setCompleted(steps.filter(({ id }) => saved.includes(id)).map(({ id }) => id));
      }
    } catch {
      // A blocked storage setting must not stop the checklist from working.
    } finally {
      setReady(true);
    }
  }, [steps]);

  function save(next: string[]) {
    setCompleted(next);
    try {
      if (next.length) window.sessionStorage.setItem(storageKey, JSON.stringify(next));
      else window.sessionStorage.removeItem(storageKey);
    } catch {
      // Keep the in-page state when browser storage is unavailable.
    }
  }

  return (
    <>
      <p className='mt-3 text-xs leading-6 text-text-secondary'>
        اگر ذخیرهٔ مرورگر فعال باشد، فقط تیک‌ها در همین تب می‌مانند و چیزی ارسال نمی‌شود.
      </p>
      <ol className='mt-4 list-decimal space-y-4 ps-5 text-sm leading-7 text-text-secondary'>
        {steps.map(({ id, title, text }) => {
          const checked = completed.includes(id);

          return (
            <li key={id}>
              <label className='inline-flex min-h-9 cursor-pointer items-start gap-2 font-bold text-text-primary'>
                <input
                  type='checkbox'
                  className='mt-1.5 size-4 shrink-0 accent-night-blue focus-visible:outline focus-visible:outline-2'
                  disabled={!ready}
                  checked={checked}
                  aria-describedby={`migration-step-${id}-note`}
                  onChange={(event) => save(event.target.checked ? [...completed, id] : completed.filter((done) => done !== id))}
                />
                <span>{title}</span>
              </label>
              <p id={`migration-step-${id}-note`}>{text}</p>
            </li>
          );
        })}
      </ol>
      <div className='mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm'>
        <p role='status' aria-live='polite' className='text-text-secondary'>
          {number.format(completed.length)} از {number.format(steps.length)} مرحله علامت خورده
        </p>
        <button
          type='button'
          disabled={!ready || completed.length === 0}
          onClick={() => save([])}
          className='min-h-9 rounded px-2 font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2 disabled:cursor-default disabled:opacity-50'
        >
          پاک‌کردن تیک‌ها
        </button>
      </div>
    </>
  );
}
