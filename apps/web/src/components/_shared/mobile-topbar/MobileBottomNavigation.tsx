import { Menu, MessageSquareText } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { Role } from '@/application/types';
import { useCurrentWorkspaceIdOptional, useUserWorkspaceInfoOptional } from '@/components/app/app.hooks';
import { Search } from '@/components/app/search';
import NewPage from '@/components/app/view-actions/NewPage';
import { NotificationBell } from '@/components/notifications';

function useSoftKeyboardOpen() {
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const baselineHeight = useRef(typeof window === 'undefined' ? 0 : window.innerHeight);

  useEffect(() => {
    const visualViewport = window.visualViewport;
    // visualViewport dimensions are divided by the pinch-zoom scale. Normalize
    // them before comparing heights so a keyboard is still detected at zoom > 1.
    const currentHeight = () => Math.min(window.innerHeight,
      visualViewport ? visualViewport.height * visualViewport.scale : window.innerHeight);
    let focusTimer: number | undefined;
    let orientationTimer: number | undefined;

    baselineHeight.current = currentHeight();

    const update = () => {
      const current = currentHeight();
      const nextKeyboardOpen = baselineHeight.current - current > 140;

      setKeyboardOpen(nextKeyboardOpen);
      if (!nextKeyboardOpen && !isTextEntryFocused()) baselineHeight.current = current;
    };

    const resetAfterFocusLeaves = () => {
      window.clearTimeout(focusTimer);
      focusTimer = window.setTimeout(update, 180);
    };

    const onOrientationChange = () => {
      window.clearTimeout(orientationTimer);
      orientationTimer = window.setTimeout(() => {
        if (!isTextEntryFocused()) baselineHeight.current = currentHeight();
        update();
      }, 250);
    };

    visualViewport?.addEventListener('resize', update);
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', onOrientationChange);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', resetAfterFocusLeaves);

    return () => {
      window.clearTimeout(focusTimer);
      window.clearTimeout(orientationTimer);
      visualViewport?.removeEventListener('resize', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', onOrientationChange);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', resetAfterFocusLeaves);
    };
  }, []);

  return keyboardOpen;
}

function isTextEntryFocused() {
  const active = document.activeElement;

  return active instanceof HTMLElement && (
    active.matches('input, textarea, select') || active.isContentEditable
  );
}

function MobileBottomNavigation({
  onFolderOpenChange,
  folderOpen = false,
}: {
  onFolderOpenChange: (open: boolean) => void;
  folderOpen?: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const workspaceId = useCurrentWorkspaceIdOptional();
  const userWorkspaceInfo = useUserWorkspaceInfoOptional();
  const keyboardOpen = useSoftKeyboardOpen();
  const role = userWorkspaceInfo?.selectedWorkspace.role;
  const canCreatePage = role === Role.Owner || role === Role.Member;

  return (
    <nav
      aria-label={t('mobileNavigation.navigation')}
      className='sticky bottom-2 z-[90] mx-3 flex h-[calc(4rem+env(safe-area-inset-bottom))] shrink-0 items-center gap-0.5 overflow-hidden rounded-full border border-border-primary bg-background-primary/95 p-1 shadow-md backdrop-blur-md [&_button]:rounded-full'
      style={{ paddingBottom: 'env(safe-area-inset-bottom)', display: keyboardOpen ? 'none' : undefined }}
      data-testid='mobile-bottom-navigation'
    >
      <button
        type='button'
        data-haf-analytics-target='mobile-menu'
        aria-label={t('mobileNavigation.menu')}
        aria-expanded={folderOpen}
        onClick={() => onFolderOpenChange(!folderOpen)}
        className={`flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-full text-text-secondary hover:bg-fill-content-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-theme-thick ${folderOpen ? 'bg-fill-content-hover text-icon-primary' : ''}`}
      >
        <Menu aria-hidden='true' className='h-5 w-5 shrink-0' />
        <span className='max-w-full truncate text-[11px] leading-4'>{t('mobileNavigation.menu')}</span>
      </button>
      <button
        type='button'
        data-haf-analytics-target='mobile-ai-chat'
        aria-label={t('mobileNavigation.aiChat')}
        onClick={() => {
          if (!workspaceId) return;
          onFolderOpenChange(false);
          navigate(`/app/${encodeURIComponent(workspaceId)}?agents=chats&item=new`);
        }}
        disabled={!workspaceId}
        className='flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-full text-text-secondary hover:bg-fill-content-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-theme-thick disabled:opacity-50'
      >
        <MessageSquareText aria-hidden='true' className='h-5 w-5 shrink-0' />
        <span className='max-w-full truncate text-[11px] leading-4'>{t('mobileNavigation.aiChat')}</span>
      </button>
      <Search mobileNav />
      <NotificationBell mobileNav />
      {canCreatePage && <NewPage mobileNav />}
    </nav>
  );
}

export default MobileBottomNavigation;
