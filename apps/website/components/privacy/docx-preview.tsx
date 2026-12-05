'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as docx from 'docx-preview';

type LoadStatus = 'loading' | 'ready' | 'error';

const DocxPreview = ({ docxUrl, showPersianStatus }: { docxUrl: string; showPersianStatus?: boolean }) => {
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<LoadStatus>('loading');

  useEffect(() => {
    const container = previewContainerRef.current;

    if (!container) return;
    const controller = new AbortController();
    const staged = document.createElement('div');

    setStatus('loading');
    container.replaceChildren();

    const load = async () => {
      try {
        const response = await fetch(docxUrl, { signal: controller.signal });

        if (!response.ok) throw new Error('Document unavailable');
        const documentData = await response.arrayBuffer();

        if (controller.signal.aborted) return;
        // Transfer the rendered result only if this document is still current.
        await docx.renderAsync(documentData, staged);
        if (controller.signal.aborted) return;
        container.replaceChildren(...Array.from(staged.childNodes));
        setStatus('ready');
      } catch {
        if (!controller.signal.aborted) setStatus('error');
      }
    };
    void load();

    return () => controller.abort();
  }, [docxUrl]);

  return (
    <>
      {showPersianStatus && status !== 'ready' && (
        <p lang='fa' dir='rtl' role={status === 'error' ? 'alert' : 'status'}
          className='mx-auto my-4 w-full max-w-[880px] rounded-lg border border-border bg-white px-4 py-3 text-sm text-text-secondary'
        >
          {status === 'loading'
            ? 'پیش‌نمایش سند AppFlowy در حال بارگیری است.'
            : 'پیش‌نمایش باز نشد. از پیوند «دانلود اصل سند AppFlowy» در بالای صفحه استفاده کنید.'}
        </p>
      )}
      <div ref={previewContainerRef} id='preview-container' lang='en' dir='ltr' aria-busy={status === 'loading'}
        className='min-w-0 max-w-full overflow-x-auto'
      />
    </>
  );
};

export default DocxPreview;
