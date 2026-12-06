import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { ReactComponent as DatabaseIcon } from '@/assets/icons/database.svg';
import { useCurrentWorkspaceId } from '@/components/app/app.hooks';

export function LibraryNavButton({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation();
  const workspaceId = useCurrentWorkspaceId();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  return <button type='button' disabled={!workspaceId} aria-current={params.get('library') === '1' ? 'page' : undefined}
    data-testid='open-database-library' className='flex h-9 w-full items-center gap-2 rounded-md px-2 text-start text-sm text-text-secondary hover:bg-fill-content-hover disabled:opacity-50'
    onClick={() => { if (!workspaceId) return; navigate(`/app/${workspaceId}?library=1`); onNavigate?.(); }}>
    <DatabaseIcon className='h-5 w-5 shrink-0' /><span>{t('databaseLibrary.title')}</span>
  </button>;
}
