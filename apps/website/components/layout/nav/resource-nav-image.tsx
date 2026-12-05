'use client';

import Image from 'next/image';
import { useState } from 'react';

/** The link keeps its visible title. A missing decorative image must not hide it. */
export function ResourceNavImage({ src, sizes }: { src: string; sizes: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <span aria-hidden='true' data-testid='resource-nav-image-fallback' className='absolute inset-0 bg-night-blue' />;
  }

  return (
    <Image
      src={src}
      alt=''
      fill
      sizes={sizes}
      unoptimized
      className='pointer-events-none object-cover'
      data-testid='resource-nav-image'
      onError={() => setFailed(true)}
    />
  );
}
