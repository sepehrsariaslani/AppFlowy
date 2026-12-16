import { CalendarDays, Mic } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { Role } from '@/application/types';
import { useCurrentWorkspaceId, useUserWorkspaceInfo } from '@/components/app/app.hooks';

export function MeetingsNavButton({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation();
  const workspaceId = useCurrentWorkspaceId();
  const userWorkspaceInfo = useUserWorkspaceInfo();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const active = params.get('meetings') === '1';

  const openMeetings = (newMeeting = false) => {
    if (!workspaceId) return;
    navigate(`/app/${workspaceId}?meetings=1${newMeeting ? '&newMeeting=1' : ''}`);
    onNavigate?.();
  };

  return (
    <div className='flex w-full flex-col gap-0.5'>
      <button type='button' disabled={!workspaceId} aria-current={active ? 'page' : undefined} data-testid='open-meetings'
        className={`flex h-9 w-full items-center gap-2 rounded-md px-2 text-start text-sm hover:bg-fill-content-hover disabled:opacity-50 ${active ? 'bg-fill-content-visible text-text-primary' : 'text-text-secondary'}`}
        onClick={() => openMeetings()}>
        <CalendarDays className='h-5 w-5 shrink-0' aria-hidden='true' />
        <span>{t('meetings.nav')}</span>
      </button>
      <button type='button' disabled={!workspaceId || userWorkspaceInfo?.selectedWorkspace.role === Role.Guest} data-testid='new-meeting-note'
        className='flex h-9 w-full items-center gap-2 rounded-md px-2 ps-9 text-start text-sm text-text-secondary hover:bg-fill-content-hover disabled:opacity-50'
        onClick={() => openMeetings(true)}>
        <Mic className='h-4 w-4 shrink-0' aria-hidden='true' />
        <span>{t('meetings.newNote')}</span>
      </button>
    </div>
  );
}
