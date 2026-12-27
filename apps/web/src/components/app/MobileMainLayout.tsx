import React, { useMemo, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { useTranslation } from 'react-i18next';

import { UIVariant } from '@/application/types';
import { ErrorType } from '@/application/utils/error-utils';
import { AFScroller } from '@/components/_shared/scroller';
import { useAppViewId, useViewErrorStatus } from '@/components/app/app.hooks';
import { ClientCompatibilityBanner } from '@/components/app/compatibility/ClientCompatibilityBanner';
import Main from '@/components/app/Main';
import DeletedPageComponent from '@/components/error/PageHasBeenDeleted';
import RecordNotFound from '@/components/error/RecordNotFound';
import SomethingError from '@/components/error/SomethingError';
import MobileBottomNavigation from '@/components/_shared/mobile-topbar/MobileBottomNavigation';

const MobileTopBar = React.lazy(() => import('@/components/_shared/mobile-topbar/MobileTopBar'));
const SettingsDialog = React.lazy(() => import('@/components/app/settings/Settings').then((module) => ({ default: module.SettingsDialog })));

function MobileMainLayout() {
  const [folderOpen, setFolderOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const viewId = useAppViewId();
  const { notFound, deleted, noAccess } = useViewErrorStatus();
  const { t } = useTranslation();

  const main = useMemo(() => {
    if (deleted) {
      return <DeletedPageComponent />;
    }

    if (noAccess) {
      return (
        <RecordNotFound
          viewId={viewId}
          error={{ type: ErrorType.Forbidden, message: t('requestAccess.title') }}
        />
      );
    }

    return notFound ? <RecordNotFound isViewNotFound /> : <Main />;
  }, [deleted, noAccess, notFound, t, viewId]);

  return (
    <div className={'flex h-screen h-[100dvh] w-screen flex-col'}>
      <div className='min-h-0 flex-1'>
      <AFScroller
        overflowXHidden
        overflowYHidden={false}
        className={'appflowy-layout appflowy-mobile-layout flex flex-col appflowy-scroll-container h-full'}
      >
        <React.Suspense
          fallback={
            <div className={'flex items-center justify-between w-full h-[48px] min-h-[48px] px-4 gap-2'} />}
        >
          <MobileTopBar variant={UIVariant.App} folderOpen={folderOpen} onFolderOpenChange={setFolderOpen}
            onOpenSettings={() => setSettingsOpen(true)} />
        </React.Suspense>
        <ClientCompatibilityBanner />

        <ErrorBoundary FallbackComponent={SomethingError} resetKeys={[viewId]}>
          {main}
        </ErrorBoundary>
      </AFScroller>
      </div>
      {!deleted && !noAccess && <MobileBottomNavigation homeOpen={folderOpen} onOpenHome={() => setFolderOpen(true)} />}
      <React.Suspense fallback={null}>
        <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} onRequestOpen={() => setSettingsOpen(true)} />
      </React.Suspense>
    </div>
  );
}

export default MobileMainLayout;
