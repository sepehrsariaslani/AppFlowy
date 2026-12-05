import { useTranslation } from 'react-i18next';

import PageIcon from '@/components/_shared/view-icon/PageIcon';
import { useSidebarSelectedViewId, useToView } from '@/components/app/app.hooks';
import { useRecent } from '@/components/app/recent/useRecent';

export function SidebarRecents() {
  const { views } = useRecent();
  const selected = useSidebarSelectedViewId();
  const toView = useToView();
  const { t } = useTranslation();
  const recent = [...(views ?? [])].sort((a, b) => Date.parse(b.last_viewed_at || '') - Date.parse(a.last_viewed_at || '')).slice(0, 8);

  if (!recent.length) return null;
  return (
    <section className='mt-4 px-2' aria-label={t('recentPages')}>
      <h2 className='px-2 py-1 text-xs font-medium text-text-secondary'>{t('recentPages')}</h2>
      {recent.map((view) => (
        <button key={view.view_id} type='button' onClick={() => void toView(view.view_id)} aria-current={selected === view.view_id ? 'page' : undefined}
          className={`flex h-8 w-full items-center gap-2 rounded-md px-2 text-start text-sm text-text-primary hover:bg-fill-content-hover ${selected === view.view_id ? 'bg-fill-content-hover' : ''}`}>
          <PageIcon view={view} iconSize={20} className='flex h-5 w-5 shrink-0 items-center justify-center' />
          <span dir='auto' className='min-w-0 flex-1 truncate'>{view.name || t('menuAppHeader.defaultNewPageName')}</span>
        </button>
      ))}
    </section>
  );
}
