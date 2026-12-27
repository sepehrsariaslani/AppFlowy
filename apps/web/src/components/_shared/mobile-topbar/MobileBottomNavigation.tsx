import { House } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Role } from '@/application/types';
import { useUserWorkspaceInfoOptional } from '@/components/app/app.hooks';
import NewPage from '@/components/app/view-actions/NewPage';
import { Search } from '@/components/app/search';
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
  onOpenHome,
  homeOpen = false,
}: {
  onOpenHome: () => void;
  homeOpen?: boolean;
}) {
  const { t } = useTranslation();
  const userWorkspaceInfo = useUserWorkspaceInfoOptional();
  const keyboardOpen = useSoftKeyboardOpen();
  const role = userWorkspaceInfo?.selectedWorkspace.role;
  const canCreatePage = role === Role.Owner || role === Role.Member;

  return (
    <nav
      aria-label={t('mobileNavigation.navigation')}
      className='sticky bottom-0 z-[90] flex h-[calc(4rem+env(safe-area-inset-bottom))] shrink-0 items-center border-t border-border-primary bg-background-primary/95 backdrop-blur-md'
      style={{ paddingBottom: 'env(safe-area-inset-bottom)', display: keyboardOpen ? 'none' : undefined }}
      data-testid='mobile-bottom-navigation'
    >
      <button
        type='button'
        aria-label={t('mobileNavigation.home')}
        aria-expanded={homeOpen}
        onClick={onOpenHome}
        className='flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-none text-text-secondary hover:bg-fill-content-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-theme-thick'
      >
        <House aria-hidden='true' className='h-5 w-5 shrink-0' />
        <span className='max-w-full truncate text-[11px] leading-4'>{t('mobileNavigation.home')}</span>
      </button>
      <Search mobileNav />
      <NotificationBell mobileNav />
      {canCreatePage && <NewPage mobileNav />}
    </nav>
  );
}

export default MobileBottomNavigation;
