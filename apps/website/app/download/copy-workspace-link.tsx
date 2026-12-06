'use client';

import { useEffect, useRef, useState } from 'react';

export default function CopyHambaftWorkspaceLink({ address }: { address: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const input = useRef<HTMLInputElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => setReady(true), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      setStatus('copied');
    } catch {
      setStatus('manual');
      input.current?.focus();
      input.current?.select();
    }
  }

  return (
    <div className='mt-5 max-w-[620px]' data-testid='hambaft-download-copy-link'>
      <label htmlFor='hambaft-web-share-address' className='mb-2 block text-sm font-semibold text-text-primary'>
        نشانی نسخهٔ وب برای اشتراک‌گذاری
      </label>
      <div className='flex flex-wrap gap-2'>
        <input
          ref={input}
          id='hambaft-web-share-address'
          readOnly
          dir='ltr'
          value={address}
          className='min-h-10 min-w-0 flex-1 rounded-lg border border-border px-3 text-sm text-text-primary focus-visible:outline focus-visible:outline-2'
        />
        <button
          type='button'
          onClick={copy}
          disabled={!ready}
          className='min-h-10 rounded-lg border border-border px-3 text-sm font-semibold focus-visible:outline focus-visible:outline-2'
        >
          کپی پیوند نسخهٔ وب
        </button>
      </div>
      <p role='status' className='mt-2 min-h-6 text-sm text-text-secondary'>
        {status === 'copied' ? 'پیوند کپی شد.' : status === 'manual' ? 'مرورگر اجازه نداد؛ نشانی را دستی کپی کنید.' : ''}
      </p>
    </div>
  );
}
