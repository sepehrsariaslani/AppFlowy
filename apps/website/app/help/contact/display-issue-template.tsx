'use client';

import { useEffect, useRef, useState } from 'react';

const example = [
  'مشکل نمایش عکس یا فونت',
  'نام صفحه و بخش:',
  'دستگاه و مرورگر:',
  'چه چیزی باید دیده می‌شد؟',
  'در عمل چه چیزی دیده شد؟',
  'در مرورگر یا دستگاه دیگر هم تکرار شد؟',
].join('\n');

export default function DisplayIssueTemplate() {
  const text = useRef<HTMLTextAreaElement>(null);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');

  useEffect(() => setReady(true), []);

  async function copyTemplate() {
    try {
      await navigator.clipboard.writeText(example);
      setStatus('copied');
    } catch {
      setStatus('manual');
      text.current?.focus();
      text.current?.select();
    }
  }

  return (
    <details className='mt-4 rounded-lg border border-border p-3' data-testid='hambaft-display-report-template'>
      <summary className='cursor-pointer rounded text-sm font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
        الگوی گزارش مشکل نمایش
      </summary>
      <p className='mt-2 text-sm leading-7 text-text-secondary'>
        این الگو را کپی کنید و بعد در یادداشت خودتان پر کنید. اگر نشانی صفحه را می‌نویسید، بخش بعد از علامت سؤال یا پیوند دعوت را نفرستید.
      </p>
      <label htmlFor='display-report-example' className='mt-2 block text-sm font-semibold text-text-primary'>متن الگو</label>
      <textarea id='display-report-example' ref={text} value={example} readOnly rows={6}
        className='mt-2 w-full min-w-0 rounded-lg border border-border bg-gray-50 px-3 py-2 text-sm leading-7 text-text-primary focus-visible:outline focus-visible:outline-2' />
      <button type='button' disabled={!ready} onClick={copyTemplate}
        className='mt-2 min-h-11 rounded-lg border border-border px-3 text-sm font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
        کپی متن الگو
      </button>
      <p role='status' className='mt-1 text-sm text-text-secondary'>
        {status === 'copied' ? 'متن الگو کپی شد.' : status === 'manual' ? 'مرورگر اجازه نداد؛ متن انتخاب‌شده را دستی کپی کنید.' : ''}
      </p>
    </details>
  );
}
