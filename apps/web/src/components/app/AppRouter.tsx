import { lazy } from 'react';
import { Route, Routes } from 'react-router-dom';

import AppWorkspaceRedirect from '@/components/app/AppWorkspaceRedirect';
import { AuthLayout } from '@/components/app/AuthLayout';
import AppPage from '@/pages/AppPage';

const TrashPage = lazy(() => import('@/pages/TrashPage'));
const InviteCode = lazy(() => import('@/components/app/landing-pages/InviteCode'));
const ApproveRequestPage = lazy(() => import('@/components/app/landing-pages/ApproveRequestPage'));
const ApproveConversion = lazy(() =>
  import('@/components/app/landing-pages/ApproveConversion').then((module) => ({ default: module.ApproveConversion }))
);
const AsGuest = lazy(() =>
  import('@/components/app/landing-pages/AsGuest').then((module) => ({ default: module.AsGuest }))
);

function AppRouter() {
  return (
    <Routes>
      <Route element={<AuthLayout />}>
        {/* Redirect from /app to /app/:workspaceId after OAuth login */}
        <Route index element={<AppWorkspaceRedirect />} />
        <Route path={':workspaceId'} element={<AppPage />} />
        <Route path={':workspaceId/:viewId'} element={<AppPage />} />
        <Route path={'trash'} element={<TrashPage />} />
      </Route>
      <Route path={'invited/:code'} element={<InviteCode />} />
      <Route path={'accept-guest-invitation'} element={<AsGuest />} />
      <Route path={'approve-guest-conversion'} element={<ApproveConversion />} />
      <Route path={'approve-request'} element={<ApproveRequestPage />} />
    </Routes>
  );
}

export default AppRouter;
