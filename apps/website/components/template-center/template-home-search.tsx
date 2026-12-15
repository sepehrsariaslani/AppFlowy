'use client';

import { useEffect, useRef, useState } from 'react';
import { useTemplatesContext } from './templates-context';
import { hambaftSiteOrigin } from '@/lib/hambaft-site-metadata';

export default function TemplateHomeSearch() {
  const { searchText, setSearchText } = useTemplatesContext();
  const inputRef = useRef<HTMLInputElement>(null);
  const [interactive, setInteractive] = useState(false);

  useEffect(() => { setInteractive(true); }, []);

  return (
    <div
      className={`template-home__search${searchText ? ' template-home__search--filled' : ''}`}
      onClick={() => inputRef.current?.focus()}
    >
      <span aria-hidden='true' className='template-home__search-icon' />
      <input
        ref={inputRef}
        aria-label={hambaftSiteOrigin ? 'جست‌وجوی قالب‌ها' : 'Search templates'}
        type='search'
        disabled={!interactive}
        placeholder={hambaftSiteOrigin ? 'جست‌وجوی قالب…' : 'Search template...'}
        value={searchText}
        onChange={(event) => setSearchText(event.target.value)}
      />
      {searchText && (
        <button
          type='button'
          aria-label={hambaftSiteOrigin ? 'پاک‌کردن جست‌وجو' : 'Clear search'}
          className='template-home__search-clear'
          onClick={() => {
            setSearchText('');
            inputRef.current?.focus();
          }}
        >
          <span aria-hidden='true' />
        </button>
      )}
    </div>
  );
}
