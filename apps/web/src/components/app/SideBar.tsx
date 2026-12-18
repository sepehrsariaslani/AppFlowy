import React, { lazy, Suspense } from 'react';

import { Role, UIVariant } from '@/application/types';
import { OutlineDrawer } from '@/components/_shared/outline';
import { AgentSidebar, useAgentNav } from '@/components/app/agents/navigation';
import { useUserWorkspaceInfo } from '@/components/app/app.hooks';
import { CalendarNavButton } from '@/components/app/calendar/CalendarNavButton';
import { FileExplorerNavButton } from '@/components/app/file-explorer/FileExplorerPage';
import { LibraryNavButton } from '@/components/app/library/LibraryNavButton';
import { MeetingsNavButton } from '@/components/app/meetings/MeetingsNavButton';
import { SidebarRecents } from '@/components/app/SidebarRecents';
import NewPage from '@/components/app/view-actions/NewPage';
import { WorkspaceChatNavButton } from '@/components/app/workspace-chat/WorkspaceChatNavButton';
import { Workspaces } from '@/components/app/workspaces';
import { NotificationBell } from '@/components/notifications';

import Outline from 'src/components/app/outline/Outline';
import { Search } from 'src/components/app/search';


const SideBarBottom = lazy(() => import('@/components/app/SideBarBottom'));

interface SideBarProps {
  drawerWidth: number;
  drawerOpened: boolean;
  toggleOpenDrawer: (status: boolean) => void;
  onResizeDrawerWidth: (width: number) => void;
}

function SideBar({ drawerWidth, drawerOpened, toggleOpenDrawer, onResizeDrawerWidth }: SideBarProps) {
  const { area } = useAgentNav();
  const [scrollTop, setScrollTop] = React.useState<number>(0);

  const handleOnScroll = React.useCallback((scrollTop: number) => {
    setScrollTop(scrollTop);
  }, []);

  const userWorkspaceInfo = useUserWorkspaceInfo();

  const role = userWorkspaceInfo?.selectedWorkspace.role;

  return (
    <OutlineDrawer
      onResizeWidth={onResizeDrawerWidth}
      width={drawerWidth}
      open={drawerOpened}
      variant={UIVariant.App}
      onClose={() => toggleOpenDrawer(false)}
      header={
        <div className="flex flex-1 items-center overflow-hidden">
          <Workspaces />
        </div>
      }
      rightActions={<NotificationBell />}
      onScroll={handleOnScroll}
    >
      <div className={'flex w-full flex-1 flex-col gap-1'}>
        <WorkspaceChatNavButton onNavigate={() => toggleOpenDrawer(false)} />
        <AgentSidebar />
        {!area && <>
        <div
          className={'sticky top-12 z-[1] mx-1 flex-col items-center justify-around gap-2 bg-surface-container-layer-00'}
        >
          <Search />
          <MeetingsNavButton />
          <CalendarNavButton />
          <LibraryNavButton />
          <FileExplorerNavButton />
          {role === Role.Guest ? null : (
            <div
              style={{
                borderColor: scrollTop > 10 ? 'var(--border-primary)' : undefined,
              }}
              className={'flex w-full border-b border-transparent pb-3'}
            >
              <NewPage />
            </div>
          )}
        </div>

        <SidebarRecents />
        <Outline width={drawerWidth} />
        </>}

        {/* Local boundary: without it the first mount of this lazy chunk suspends
            up to the root Suspense and hides the already-rendered app. */}
        <Suspense fallback={null}>
          <SideBarBottom showWorkspaceActions={role !== Role.Guest} />
        </Suspense>
      </div>
    </OutlineDrawer>
  );
}

export default SideBar;
