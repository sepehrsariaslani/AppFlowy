import React from 'react';
import { useTranslation } from 'react-i18next';
import SwipeableViews from '@/components/_shared/swipeable-views';

import MobileMore from '@/components/_shared/mobile-topbar/MobileMore';
import { AFScroller } from '@/components/_shared/scroller';
import { ViewTab, ViewTabs } from '@/components/_shared/tabs/ViewTabs';
import { useAppOutline, useAppViewId, useToView } from '@/components/app/app.hooks';
import { AgentSidebar, useAgentNav } from '@/components/app/agents/navigation';
import { CalendarNavButton } from '@/components/app/calendar/CalendarNavButton';
import { MeetingsNavButton } from '@/components/app/meetings/MeetingsNavButton';
import { LibraryNavButton } from '@/components/app/library/LibraryNavButton';
import { FileExplorerNavButton } from '@/components/app/file-explorer/FileExplorerPage';
import { WorkspaceChatNavButton } from '@/components/app/workspace-chat/WorkspaceChatNavButton';
import MobileFavorite from '@/components/app/favorite/MobileFavorite';
import MobileRecent from '@/components/app/recent/MobileRecent';
import MobileWorkspaces from '@/components/app/workspaces/MobileWorkspaces';
import { getTextDirection } from '@/i18n/document-locale';


import MobileOutline from 'src/components/_shared/mobile-outline/MobileOutline';

enum ViewTabsKey {
  Space,
  Recent,
  Favorite,
}

function MobileFolder({ onClose, onOpenSettings }: { onClose: () => void; onOpenSettings?: () => void }) {
  const { area } = useAgentNav();
  const outline = useAppOutline();
  const viewId = useAppViewId();
  const navigateToView = useToView();
  const [selectedTab, setSelectedTab] = React.useState<ViewTabsKey>(ViewTabsKey.Space);
  const { t, i18n } = useTranslation();
  const direction = getTextDirection(i18n.resolvedLanguage ?? i18n.language);

  return (
    <AFScroller overflowXHidden className={'flex w-full flex-1 flex-col gap-2'}>
      <div className={'w-full bg-background-primary p-2 pb-0'}>
        <div className={'mb-2 flex items-start justify-between gap-2'}>
          <div className={'flex-1'}>
            <MobileWorkspaces onClose={onClose} />
          </div>
          <MobileMore onClose={onClose} onOpenSettings={onOpenSettings} />
        </div>
        <AgentSidebar onNavigate={onClose} />
        {!area && <WorkspaceChatNavButton onNavigate={onClose} />}
        {!area && <MeetingsNavButton onNavigate={onClose} />}
        {!area && <CalendarNavButton onNavigate={onClose} />}
        {!area && <LibraryNavButton onNavigate={onClose} />}
        {!area && <FileExplorerNavButton onNavigate={onClose} />}
        {!area && <ViewTabs
          value={selectedTab}
          sx={{
            '& .MuiTabs-indicator': {
              transform: 'scaleX(0.4)',
            },
          }}
          onChange={(_, value) => setSelectedTab(value)}
        >
          <ViewTab value={ViewTabsKey.Space} label={t('sideBar.Spaces')} />
          <ViewTab value={ViewTabsKey.Recent} label={t('sideBar.recent')} />
          <ViewTab value={ViewTabsKey.Favorite} label={t('sideBar.favorites')} />
        </ViewTabs>}
      </div>

      {!area && <SwipeableViews
        axis={direction === 'rtl' ? 'x-reverse' : 'x'}
        index={selectedTab}
        onChangeIndex={setSelectedTab}
        className={'h-full'}
        containerStyle={{
          height: '100%',
        }}
      >
        <div className={'transform-gpu px-2 pb-[60px]'}>
          {outline && (
            <MobileOutline outline={outline} onClose={onClose} selectedViewId={viewId} navigateToView={navigateToView} />
          )}
        </div>
        <div className={'transform-gpu px-2 pb-[60px]'}>
          <MobileRecent onClose={onClose} />
        </div>
        <div className={'transform-gpu px-2 pb-[60px]'}>
          <MobileFavorite onClose={onClose} />
        </div>
      </SwipeableViews>}
    </AFScroller>
  );
}

export default MobileFolder;
