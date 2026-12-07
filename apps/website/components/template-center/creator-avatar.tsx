'use client';

import { hambaftSiteOrigin } from '@/lib/hambaft-site-metadata';
import { colorArray, stringToColor } from '@/lib/utils';
import Image from 'next/image';
import { useState } from 'react';

function CreatorAvatar({ src, name }: { src: string; name: string }) {
  const persian = Boolean(hambaftSiteOrigin);
  const creatorName = name.trim() || (persian ? 'سازندهٔ قالب' : 'Template creator');
  const initial = Array.from(creatorName)[0].toUpperCase();
  const [failedSource, setFailedSource] = useState<string>();
  const showImage = Boolean(src && failedSource !== src);

  return (
    <div
      className='avatar relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-gray-200 text-sm font-medium text-white'
      style={{ backgroundColor: showImage ? '#FFFFFF' : stringToColor(creatorName, colorArray) }}
    >
      {showImage ? (
        <Image
          alt={persian ? `تصویر ${creatorName}` : `${creatorName} avatar`}
          className='object-contain p-2'
          fill
          sizes='40px'
          src={src}
          onError={() => setFailedSource(src)}
          suppressHydrationWarning
        />
      ) : (
        <span data-testid='template-creator-initial' aria-hidden='true'>{initial}</span>
      )}
    </div>
  );
}

export default CreatorAvatar;
