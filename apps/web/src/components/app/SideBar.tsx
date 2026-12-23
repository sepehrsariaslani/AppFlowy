import React, { lazy, Suspense } from 'react';

import { Role, UIVariant } from '@/application/types';
import { OutlineDrawer } from '@/components/_shared/outline';
import { AgentSidebar, useAgentNav } from '@/components/app/agents/navigation';
import { useUserWorkspaceInfo } from '@/components/app/app.hooks';
import { CalendarNavButton } from '@/components/app/calendar/CalendarNavButton';
import { FileExplorerNavButton } from '@/components/app/file-explorer/FileExplorerPage';
import { LibraryNavButton } from '@/components/app/library/LibraryNavButton';
import { MeetingsNavButton } from '@/components/app/meetings/MeetingsNavButton';
import { SidebarPageTabs } from '@/components/app/SidebarPageTabs';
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
    >
      <div className='flex w-full flex-1 flex-col gap-1'>
        {!area && <div className='px-2 pt-2'><Search /></div>}
        <div className='flex flex-col gap-0.5 px-2'>
          <AgentSidebar expandedNavigation />
          <WorkspaceChatNavButton />
        </div>
        {!area && <>
        <div
          className='flex flex-col gap-0.5 px-2'
        >
          <MeetingsNavButton />
          <CalendarNavButton />
          <LibraryNavButton />
          <FileExplorerNavButton />
          {role === Role.Guest ? null : (
            <div className='flex w-full pb-1'>
              <NewPage />
            </div>
          )}
        </div>

        <SidebarPageTabs />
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
