import { MessagesSquare } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { Role } from '@/application/types';
import { useCurrentWorkspaceId, useUserWorkspaceInfo } from '@/components/app/app.hooks';
import { sidebarNavigationItem } from '@/components/app/sidebar-navigation';

export function WorkspaceChatNavButton({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation();
  const workspaceId = useCurrentWorkspaceId();
  const role = useUserWorkspaceInfo()?.selectedWorkspace.role;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const active = params.get('workspaceChat') === '1';
  const canOpenChat = Boolean(workspaceId) && (role === Role.Owner || role === Role.Member);

  return (
    <button
      type='button'
      data-haf-analytics-target='workspace-chat'
      disabled={!canOpenChat}
      aria-current={active ? 'page' : undefined}
      title={role === Role.Guest ? t('workspaceChat.guestUnavailable') : undefined}
      data-testid='open-workspace-chat'
      className={sidebarNavigationItem(active)}
      onClick={() => {
        if (!canOpenChat || !workspaceId) return;
        navigate(`/app/${workspaceId}?workspaceChat=1`);
        onNavigate?.();
      }}
    >
      <MessagesSquare className='h-5 w-5 shrink-0' aria-hidden='true' />
      <span>{t('workspaceChat.nav')}</span>
    </button>
  );
}
