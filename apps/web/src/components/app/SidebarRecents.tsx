import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import RecentListSkeleton from '@/components/_shared/skeleton/RecentListSkeleton';
import PageIcon from '@/components/_shared/view-icon/PageIcon';
import { useSidebarSelectedViewId } from '@/components/app/app.hooks';
import { useFavoriteNavigation as useSidebarPageNavigation } from '@/components/app/favorite/useFavoriteNavigation';
import { useRecent } from '@/components/app/recent/useRecent';

export function SidebarRecents({ embedded = false }: { embedded?: boolean }) {
  const { views } = useRecent();
  const selected = useSidebarSelectedViewId();
  const toView = useSidebarPageNavigation(views);
  const { t } = useTranslation();
  const [showAll, setShowAll] = useState(false);
  const recent = [...(views ?? [])].sort((a, b) =>
    (Date.parse(b.last_viewed_at || '') || 0) - (Date.parse(a.last_viewed_at || '') || 0)
  );

  if (embedded && !views) return <RecentListSkeleton rows={3} />;
  if (!recent.length) {
    return embedded ? <p className='px-2 py-3 text-xs text-text-secondary'>{t('sideBar.emptyRecent')}</p> : null;
  }
  return (
    <section className={embedded ? 'flex flex-col' : 'mt-4 px-2'} aria-label={t('recentPages')}>
      {!embedded && <h2 className='px-2 py-1 text-xs font-medium text-text-secondary'>{t('recentPages')}</h2>}
      {(showAll ? recent : recent.slice(0, 8)).map((view) => (
        <button key={view.view_id} type='button' onClick={() => void toView(view.view_id)} aria-current={selected === view.view_id ? 'page' : undefined}
          className={`flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-start text-sm text-text-primary hover:bg-fill-content-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-theme-thick [@media(pointer:coarse)]:min-h-[44px] ${selected === view.view_id ? 'bg-fill-content-visible' : ''}`}>
          <PageIcon view={view} iconSize={20} className='flex h-5 w-5 shrink-0 items-center justify-center' />
          <span dir='auto' className='min-w-0 flex-1 truncate'>{view.name || t('menuAppHeader.defaultNewPageName')}</span>
        </button>
      ))}
      {recent.length > 8 && !showAll && <button type='button' onClick={() => setShowAll(true)}
        className='min-h-8 rounded-md px-2 text-start text-xs text-text-secondary hover:bg-fill-content-hover'>
        {t('button.more')}
      </button>}
    </section>
  );
}
