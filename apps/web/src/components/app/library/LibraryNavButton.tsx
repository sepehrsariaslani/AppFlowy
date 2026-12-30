import { Database } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useCurrentWorkspaceId } from '@/components/app/app.hooks';
import { sidebarNavigationItem } from '@/components/app/sidebar-navigation';

export function LibraryNavButton({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation();
  const workspaceId = useCurrentWorkspaceId();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const active = params.get('library') === '1';

  return <button type='button' data-haf-analytics-target='database-library' disabled={!workspaceId} aria-current={active ? 'page' : undefined}
    data-testid='open-database-library' className={sidebarNavigationItem(active)}
    onClick={() => { if (!workspaceId) return; navigate(`/app/${workspaceId}?library=1`); onNavigate?.(); }}>
    <Database aria-hidden='true' className='h-5 w-5 shrink-0' /><span>{t('databaseLibrary.title')}</span>
  </button>;
}
