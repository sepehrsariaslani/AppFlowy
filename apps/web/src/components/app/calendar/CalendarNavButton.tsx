import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useCurrentWorkspaceId } from '@/components/app/app.hooks';

export function CalendarNavButton({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation();
  const workspaceId = useCurrentWorkspaceId();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  return (
    <button
      type='button'
      disabled={!workspaceId}
      aria-current={params.get('calendar') === '1' ? 'page' : undefined}
      data-testid='open-personal-calendar'
      className='flex h-9 w-full items-center gap-2 rounded-md px-2 text-start text-sm text-text-secondary hover:bg-fill-content-hover disabled:opacity-50'
      onClick={() => {
        if (!workspaceId) return;
        navigate(`/app/${workspaceId}?calendar=1`);
        onNavigate?.();
      }}
    >
      <CalendarMonthOutlined className='h-5 w-5 shrink-0' aria-hidden='true' />
      <span>{t('personalCalendar.title')}</span>
    </button>
  );
}
