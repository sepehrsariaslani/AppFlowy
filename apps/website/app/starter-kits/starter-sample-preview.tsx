'use client';

import { useEffect, useRef, useState } from 'react';

type Preview = { kind: 'loading' | 'failed' } | { kind: 'ready'; rows: string[][] };

function parseStarterSample(fileText: string, expectedHeaders: readonly string[]) {
  // The bundled public starters use UTF-8 with one unquoted row per line.
  // If the file format changes, keep the download but don't show misleading cells.
  if (fileText.length > 16_384 || fileText.includes('"')) throw new Error('Unsupported starter sample');
  const [header, ...lines] = fileText.trim().split(/\r?\n/);
  const fields = header.split(',');
  const rows = lines.map((row) => row.split(','));

  if (fields.length !== expectedHeaders.length ||
      !expectedHeaders.every((name, index) => name === fields[index]) ||
      rows.length === 0 || rows.length > 10 ||
      rows.some((row) => row.length !== fields.length)) {
    throw new Error('Unexpected starter sample columns');
  }
  return rows;
}

export default function StarterSamplePreview({ filename, fields, label, testId }: {
  filename: string;
  fields: readonly string[];
  label: string;
  testId: string;
}) {
  const file = `/starter-files/${encodeURIComponent(filename)}`;
  const details = useRef<HTMLDetailsElement>(null);
  const previewHeading = useRef<HTMLElement>(null);
  const [ready, setReady] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [preview, setPreview] = useState<Preview>({ kind: 'loading' });

  useEffect(() => {
    const element = details.current;
    if (!element) return;
    const sync = () => setExpanded(element.open);

    element.addEventListener('toggle', sync);
    sync();
    setReady(true);
    return () => element.removeEventListener('toggle', sync);
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const controller = new AbortController();

    setPreview({ kind: 'loading' });
    void (async () => {
      try {
        const response = await fetch(file, { signal: controller.signal, redirect: 'error', cache: 'no-store' });
        if (!response.ok || !response.headers.get('content-type')?.includes('text/csv')) {
          throw new Error('Sample file unavailable');
        }
        const rows = parseStarterSample(await response.text(), fields);

        if (!controller.signal.aborted) setPreview({ kind: 'ready', rows });
      } catch {
        if (!controller.signal.aborted) setPreview({ kind: 'failed' });
      }
    })();
    return () => controller.abort();
  }, [attempt, expanded, fields, file]);

  return (
    <details ref={details} data-testid={testId} data-ready={ready}
      className='mt-4 w-full min-w-0 rounded-lg border border-border p-3'
    >
      <summary ref={previewHeading} className='cursor-pointer rounded text-sm font-medium text-text-primary focus-visible:outline focus-visible:outline-2'>
        {label}
      </summary>
      {expanded && preview.kind === 'loading' && (
        <p role='status' className='mt-2 text-sm text-text-secondary'>در حال خواندن فایل نمونه…</p>
      )}
      {expanded && preview.kind === 'failed' && (
        <div className='mt-2 text-sm leading-7 text-text-secondary'>
          <p role='status'>پیش‌نمایش بارگذاری نشد. می‌توانید لینک دانلود بالا را جداگانه امتحان کنید.</p>
          <button type='button' onClick={(event) => {
            if (event.currentTarget.ownerDocument.activeElement === event.currentTarget) {
              previewHeading.current?.focus();
            }
            setAttempt((previous) => previous + 1);
          }}
            className='mt-1 rounded font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
          >تلاش دوباره</button>
        </div>
      )}
      {expanded && preview.kind === 'ready' && (
        <>
          <p className='mt-2 text-xs text-text-secondary sm:hidden'>برای دیدن بقیهٔ ستون‌ها، جدول را افقی حرکت دهید.</p>
          <div tabIndex={0} role='region' aria-label={label}
          className='mt-2 max-w-full overflow-x-auto rounded focus-visible:outline focus-visible:outline-2'>
          <table className='w-full border-collapse text-start text-sm'>
            <caption className='mb-2 text-start text-text-secondary'>ردیف‌های نمایشیِ فایل قابل‌دانلود</caption>
            <thead>
              <tr>
                {fields.map((name) => <th key={name} scope='col' className='border-b border-border p-2 text-start'>{name}</th>)}
              </tr>
            </thead>
            <tbody>
              {preview.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, index) => (
                    <td key={index} className='min-w-20 border-b border-border p-2 text-start'>
                      <bdi dir={/^\d+(?:[-./]\d+)*$/.test(cell) ? 'ltr' : 'auto'}>{cell}</bdi>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}
    </details>
  );
}
