import { createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';

import type { FlatSubItemInclude } from '@/application/database-yjs/native-sub-items';

export const GridSubItemDisplayContext = createContext<{
  flat: boolean;
  include: FlatSubItemInclude;
  chooseIncluded: (include: FlatSubItemInclude) => void;
  toggleFlat: () => void;
} | undefined>(undefined);

export function GridSubItemDisplay() {
  const display = useContext(GridSubItemDisplayContext);
  const { t } = useTranslation();

  if (!display) return null;

  return (
    <div className='mx-4 my-1 flex min-w-0 flex-wrap items-center gap-2'>
      <button
        type='button'
        aria-pressed={display.flat}
        className='max-w-full rounded-lg border border-border-primary px-2 py-1 text-start text-sm text-text-secondary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick aria-pressed:bg-fill-content aria-pressed:text-text-primary'
        onClick={display.toggleFlat}
      >
        {t('grid.flatSubItems', 'Show sub-items as separate rows')}
      </button>
      {display.flat && (
        <label className='flex max-w-full flex-wrap items-center gap-2 text-sm text-text-secondary'>
          {t('grid.subItemInclude.label', 'Include rows')}
          <select
            className='max-w-full rounded-lg border border-border-primary bg-fill-content px-2 py-1 text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'
            value={display.include}
            onChange={(event) => {
              const value = event.currentTarget.value;

              if (value === 'all' || value === 'parents' || value === 'children') display.chooseIncluded(value);
            }}
          >
            <option value='all'>{t('grid.subItemInclude.all', 'Parent rows and sub-items')}</option>
            <option value='parents'>{t('grid.subItemInclude.parents', 'Parent rows only')}</option>
            <option value='children'>{t('grid.subItemInclude.children', 'Sub-items only')}</option>
          </select>
        </label>
      )}
    </div>
  );
}
