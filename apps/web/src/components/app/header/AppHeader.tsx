import { IconButton, Tooltip } from '@mui/material';
import { lazy, memo, Suspense, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { UIVariant } from '@/application/types';
import { ReactComponent as AIChatMark } from '@/assets/icons/ai_chat.svg';
import { ReactComponent as DoubleArrowRight } from '@/assets/icons/double_arrow_right.svg';
import { Breadcrumb } from '@/components/_shared/breadcrumb';
import { useOutlinePopover } from '@/components/_shared/outline/outline.hooks';
import OutlinePopover from '@/components/_shared/outline/OutlinePopover';
import BreadcrumbSkeleton from '@/components/_shared/skeleton/BreadcrumbSkeleton';
import { useAppRendered, useToView, useBreadcrumb } from '@/components/app/app.hooks';
import LockedBadge from '@/components/app/header/LockedBadge';
import Recent from '@/components/app/recent/Recent';

const RightMenu = lazy(() => import('@/components/app/header/RightMenu'));

interface AppHeaderProps {
  onOpenDrawer: () => void;
  drawerWidth: number;
  openDrawer: boolean;
  onCloseDrawer: () => void;
  assistantPanelOpen: boolean;
  onToggleAssistantPanel: () => void;
}

const HEADER_HEIGHT = 48;

export function AppHeader({ onOpenDrawer, openDrawer, onCloseDrawer, assistantPanelOpen, onToggleAssistantPanel }: AppHeaderProps) {
  const { t } = useTranslation();
  const { openPopover, debounceClosePopover, handleOpenPopover, debounceOpenPopover, handleClosePopover } =
    useOutlinePopover({
      onOpenDrawer,
      openDrawer,
      onCloseDrawer,
    });

  const isTrash = window.location.pathname === '/app/trash';

  const crumbs = useBreadcrumb();

  const displayMenuButton = !openDrawer && window.innerWidth >= 480;

  const toView = useToView();
  const rendered = useAppRendered();

  const recent = useMemo(() => <Recent />, []);

  return (
    <div
      style={{
        backdropFilter: 'saturate(180%) blur(16px)',
        background: 'var(--bg-header)',
        height: HEADER_HEIGHT,
        minHeight: HEADER_HEIGHT,
      }}
      className={'appflowy-top-bar sticky top-0 z-[100] flex transform-gpu px-5'}
    >
      <div className={'flex w-full items-center justify-between gap-4 overflow-hidden'}>
        {displayMenuButton && (
          <OutlinePopover
            {...{
              onMouseEnter: handleOpenPopover,
              onMouseLeave: debounceClosePopover,
            }}
            open={openPopover}
            onClose={debounceClosePopover}
            content={recent}
          >
            <IconButton
              size={'small'}
              {...{
                onMouseEnter: debounceOpenPopover,
                onMouseLeave: debounceClosePopover,
                onClick: () => {
                  handleClosePopover();
                  onOpenDrawer();
                },
              }}
            >
              <DoubleArrowRight className={'text-text-secondary'} />
            </IconButton>
          </OutlinePopover>
        )}
        <div className={'h-full flex-1 overflow-hidden'}>
          {isTrash || (crumbs && crumbs.length === 0) ? null : !crumbs ? (
            <div className={'flex h-[48px] items-center'}>
              <BreadcrumbSkeleton />
            </div>
          ) : (
            <Breadcrumb toView={toView} variant={UIVariant.App} crumbs={crumbs} />
          )}
        </div>
        <LockedBadge />
        <Tooltip title={t(assistantPanelOpen ? 'agentStudio.closeAssistantPanel' : 'agentStudio.openAssistantPanel')}>
          <IconButton
            size={'small'}
            aria-label={t(assistantPanelOpen ? 'agentStudio.closeAssistantPanel' : 'agentStudio.openAssistantPanel')}
            aria-pressed={assistantPanelOpen}
            onClick={onToggleAssistantPanel}
            className={'!h-9 !w-9 !shrink-0 !rounded-full !border !border-border-primary'}
          >
            <AIChatMark className={'h-5 w-5 text-text-primary'} />
          </IconButton>
        </Tooltip>
        {rendered && (
          <Suspense fallback={null}>
            <RightMenu />
          </Suspense>
        )}
      </div>
    </div>
  );
}

export default memo(AppHeader);
