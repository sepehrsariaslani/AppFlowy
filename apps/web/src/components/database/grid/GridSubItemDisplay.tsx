import { createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';

export const GridSubItemDisplayContext = createContext<{
  flat: boolean;
  toggleFlat: () => void;
} | undefined>(undefined);

export function GridSubItemDisplay() {
  const display = useContext(GridSubItemDisplayContext);
  const { t } = useTranslation();

  if (!display) return null;

  return (
    <div className='mx-4 my-1 flex min-w-0'>
      <button
        type='button'
        aria-pressed={display.flat}
        className='max-w-full rounded-lg border border-border-primary px-2 py-1 text-start text-sm text-text-secondary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick aria-pressed:bg-fill-content aria-pressed:text-text-primary'
        onClick={display.toggleFlat}
      >
        {t('grid.flatSubItems', 'Show sub-items as separate rows')}
      </button>
    </div>
  );
}
