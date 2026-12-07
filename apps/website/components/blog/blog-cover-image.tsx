'use client';

import { useEffect, useRef, useState } from 'react';

export default function BlogCoverImage({ src, className, loading, fetchPriority }: {
  src: string;
  className: string;
  loading?: 'lazy' | 'eager';
  fetchPriority?: 'high' | 'low' | 'auto';
}) {
  const img = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const current = img.current;

    // An early asset error may arrive before the React listener is attached.
    if (current?.complete && !current.naturalWidth) setFailed(true);
  }, []);

  if (failed) {
    return (
      <span lang='fa' dir='rtl' data-testid='blog-cover-fallback'
        className='flex h-full min-h-20 items-center justify-center px-3 text-center text-sm text-text-secondary'>
        تصویر در دسترس نیست
      </span>
    );
  }

  return (
    <img ref={img} src={src} alt='' className={className} loading={loading}
      fetchPriority={fetchPriority} data-testid='blog-cover-image' onError={() => setFailed(true)}
    />
  );
}
