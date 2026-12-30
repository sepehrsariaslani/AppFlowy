import { Calendar } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useCurrentWorkspaceId } from '@/components/app/app.hooks';
import { sidebarNavigationItem } from '@/components/app/sidebar-navigation';

export function CalendarNavButton({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation();
  const workspaceId = useCurrentWorkspaceId();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const active = params.get('calendar') === '1';

  return (
    <button
      type='button'
      data-haf-analytics-target='calendar'
      disabled={!workspaceId}
      aria-current={active ? 'page' : undefined}
      data-testid='open-personal-calendar'
      className={sidebarNavigationItem(active)}
      onClick={() => {
        if (!workspaceId) return;
        navigate(`/app/${workspaceId}?calendar=1`);
        onNavigate?.();
      }}
    >
      <Calendar className='h-5 w-5 shrink-0' aria-hidden='true' />
      <span>{t('personalCalendar.title')}</span>
    </button>
  );
}
