import { useContext, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { RowPeekNavigationContext } from '@/components/database/row-peek/RowPeekNavigation';
import { Separator } from '@/components/ui/separator';

/** A temporary reading layout; the row and its editors remain mounted across tab changes. */
export function RowPageSections({
  properties,
  discussion,
  content,
}: {
  properties: ReactNode;
  discussion: ReactNode;
  content: ReactNode;
}) {
  const { t } = useTranslation();
  const navigation = useContext(RowPeekNavigationContext);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const [tabbed, setTabbed] = useState(false);
  const [active, setActive] = useState<'properties' | 'content'>('content');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  const focusTab = useRef<'content' | 'properties' | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!pending && tabbed && focusTab.current) {
      document.getElementById(`${id}-${focusTab.current}-tab`)?.focus();
      focusTab.current = null;
    }
  }, [active, id, pending, tabbed]);

  const change = async (action: () => void) => {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setError(false);
    try {
      const focused = document.activeElement;

      if (!navigation && focused instanceof HTMLElement && root.current?.contains(focused)) focused.blur();
      if (navigation && !(await navigation.prepare(root.current))) {
        if (mounted.current) setError(true);
        return;
      }

      if (mounted.current) action();
    } catch {
      if (mounted.current) setError(true);
    } finally {
      running.current = false;
      if (mounted.current) setPending(false);
    }
  };

  const selectTab = (name: 'content' | 'properties') => {
    if (active === name) return;
    void change(() => {
      focusTab.current = name;
      setActive(name);
    });
  };

  const showProperties = !tabbed || active === 'properties';
  const showContent = !tabbed || active === 'content';

  return (
    <div ref={root} className='row-page-body flex w-full flex-1 flex-col gap-4'>
      <div className='flex flex-wrap items-center gap-2 px-[var(--row-page-inset,96px)] max-sm:px-6'>
        <button
          type='button'
          className='rounded-md px-2 py-1 text-sm text-text-secondary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'
          aria-pressed={tabbed}
          disabled={pending}
          onClick={() => void change(() => setTabbed(!tabbed))}
        >
          {t('grid.rowPage.temporaryTabs')}
        </button>
        {tabbed && <span className='text-xs text-text-tertiary'>{t('grid.rowPage.temporaryTabsHint')}</span>}
      </div>
      {error && (
        <div role='alert' className='px-[var(--row-page-inset,96px)] text-sm text-text-error max-sm:px-6'>
          {t('grid.rowPage.tabChangeFailed')}
        </div>
      )}
      {tabbed && (
        <div
          role='tablist'
          aria-label={t('grid.rowPage.sections')}
          className='flex gap-1 overflow-x-auto px-[var(--row-page-inset,96px)] max-sm:px-6'
        >
          {(['content', 'properties'] as const).map((name) => (
            <button
              key={name}
              type='button'
              role='tab'
              id={`${id}-${name}-tab`}
              aria-controls={`${id}-${name}-panel`}
              aria-selected={active === name}
              tabIndex={active === name ? 0 : -1}
              onKeyDown={(event) => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                selectTab(
                  event.key === 'Home'
                    ? 'content'
                    : event.key === 'End'
                    ? 'properties'
                    : name === 'content'
                    ? 'properties'
                    : 'content'
                );
              }}
              className='whitespace-nowrap rounded-md px-3 py-1 text-sm text-text-secondary hover:bg-fill-content-hover aria-selected:bg-fill-content-hover aria-selected:text-text-primary'
              disabled={pending}
              onClick={() => selectTab(name)}
            >
              {t(name === 'content' ? 'grid.rowPage.contentTab' : 'grid.rowPage.propertiesTab')}
            </button>
          ))}
        </div>
      )}
      <div
        id={`${id}-properties-panel`}
        role={tabbed ? 'tabpanel' : undefined}
        aria-labelledby={tabbed ? `${id}-properties-tab` : undefined}
        hidden={!showProperties}
        style={{ display: showProperties ? undefined : 'none' }}
      >
        {properties}
      </div>
      {!tabbed && (
        <div className='row-properties-divider px-[var(--row-page-inset,96px)] max-sm:px-6'>
          <Separator />
        </div>
      )}
      <div
        id={`${id}-content-panel`}
        role={tabbed ? 'tabpanel' : undefined}
        aria-labelledby={tabbed ? `${id}-content-tab` : undefined}
        hidden={!showContent}
        style={{ display: showContent ? undefined : 'none' }}
      >
        <div className='flex flex-col gap-4'>
          {discussion}
          <div className='row-document-divider px-[var(--row-page-inset,96px)] max-sm:px-6'>
            <Separator />
          </div>
          {content}
        </div>
      </div>
    </div>
  );
}
