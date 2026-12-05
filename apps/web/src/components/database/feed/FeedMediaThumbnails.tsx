import { useRef, useState } from 'react';

import { FileMediaType } from '@/application/database-yjs/cell.type';
import { useAuthenticatedImage } from '@/components/_shared/hooks/useAuthenticatedImage';
import { isAppFlowyAuthenticatedFileUrl } from '@/utils/file-storage-url';

function FeedMediaThumbnail({ url, name }: { url: string; name: string }) {
  const boxRef = useRef<HTMLSpanElement>(null);
  const src = useAuthenticatedImage(url, { fit: 'contain', boxRef });
  const [failed, setFailed] = useState(false);

  if (failed) return null;

  return (
    <span className='block h-[120px] w-full min-w-0 max-w-[240px]' ref={boxRef}>
      {src ? <img alt={name} className='h-full w-full object-contain' loading='lazy' onError={() => setFailed(true)} src={src} /> : null}
    </span>
  );
}

export function FeedMediaThumbnails({ data }: { data: unknown }) {
  if (!Array.isArray(data)) return null;

  // Collapsed native cards preview at most the first two attachments. Do not
  // make network requests to external links on behalf of a Feed reader.
  const images = data.slice(0, 2).flatMap((item) => {
    if (!item || item.file_type !== FileMediaType.Image || typeof item.url !== 'string' ||
        !isAppFlowyAuthenticatedFileUrl(item.url)) return [];

    return [{ url: item.url, name: typeof item.name === 'string' ? item.name : '' }];
  });

  if (!images.length) return null;

  return (
    <div className='flex flex-wrap gap-2' data-testid='feed-media-thumbnails'>
      {images.map(({ url, name }, index) => <FeedMediaThumbnail key={`${index}:${url}`} name={name} url={url} />)}
    </div>
  );
}
