import { CalendarDays } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useCurrentWorkspaceId } from '@/components/app/app.hooks';
import { sidebarNavigationItem } from '@/components/app/sidebar-navigation';

export function MeetingsNavButton({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation();
  const workspaceId = useCurrentWorkspaceId();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const active = params.get('meetings') === '1';

  const openMeetings = () => {
    if (!workspaceId) return;
    navigate(`/app/${workspaceId}?meetings=1`);
    onNavigate?.();
  };

  return (
    <button type='button' data-haf-analytics-target='meetings' disabled={!workspaceId} aria-current={active ? 'page' : undefined} data-testid='open-meetings'
      className={sidebarNavigationItem(active)} onClick={openMeetings}>
      <CalendarDays className='h-5 w-5 shrink-0' aria-hidden='true' />
      <span>{t('meetings.nav')}</span>
    </button>
  );
}
