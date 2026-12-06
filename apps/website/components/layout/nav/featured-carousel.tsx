'use client';

import Link from 'next/link';
import { useState } from 'react';

import { ResourceNavImage } from '@/components/layout/nav/resource-nav-image';
import type { Item } from '@/lib/config/navigation';

function FeaturedCarousel({ items, onNavigate }: { items: Item[]; onNavigate?: () => void }) {
  const [selected, setSelected] = useState(0);
  const active = selected < items.length ? selected : 0;
  const current = items[active];
  if (!current) return null;

  return (
    <div className='relative block h-full min-h-[224px] w-[320px] max-w-full shrink-0 rounded-[12px] bg-night-blue'
      data-testid='hambaft-featured-resources'
    >
      <Link
        href={current.href || ''}
        target={current.href?.startsWith('https') ? '_blank' : ''}
        onClick={onNavigate}
        className='absolute inset-0 overflow-hidden rounded-[12px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'
      >
        {current.image && (
          <ResourceNavImage key={current.image.src} src={current.image.src} sizes='320px' />
        )}
        <div className='absolute inset-0 pointer-events-none'
          style={{ background: 'linear-gradient(180deg, rgba(0, 0, 0, 0) 40%, rgba(0, 0, 0, 0.75) 100%)' }} />
        <p className='absolute bottom-12 inset-x-4 text-style-h5 font-semibold text-white'>
          {current.name}
        </p>
      </Link>
      {items.length > 1 && (
        <div role='group' aria-label='انتخاب پیشنهاد' className='absolute bottom-2 start-3 flex items-center gap-1'>
          {items.map((item, index) => (
            <button type='button' key={item.key}
              aria-pressed={index === active} aria-label={'نمایش «' + item.name + '»'}
              onClick={() => setSelected(index)}
              className='inline-flex h-8 w-8 min-h-8 min-w-8 flex-none items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-white'
            >
              <span aria-hidden='true' className={index === active ? 'h-2 w-5 rounded-full bg-white' : 'h-2 w-2 rounded-full bg-white/70'} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default FeaturedCarousel;
