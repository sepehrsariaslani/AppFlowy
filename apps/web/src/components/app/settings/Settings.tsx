import Dialog from '@mui/material/Dialog';
import { ArrowLeft, X } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';

import { getMcpServerStatus } from '@/application/services/domains/mcp';
import { Role, SettingMenuItem } from '@/application/types';
import { useCurrentWorkspaceId, useIsOfficialHosted, useUserWorkspaceInfo } from '@/components/app/app.hooks';
import { useServerInfoState } from '@/components/app/hooks/useServerInfo';
import { AccountAppPanel } from '@/components/app/settings/AccountAppPanel';
import { ManageDataPanel } from '@/components/app/settings/ManageDataPanel';
import { useMcpPendingRequestCount } from '@/components/app/settings/mcp/pendingRequestCount';
import { MembersPanel } from '@/components/app/settings/MembersPanel';
import { ProfilePanel } from '@/components/app/settings/ProfilePanel';
import SettingMenu from '@/components/app/settings/SettingMenu';
import { WorkerSettingsPanel } from '@/components/app/settings/WorkerSettingsPanel';
import { useCurrentUserOptional } from '@/components/main/app.hooks';
import { useMcpConfiguration } from '@/components/mcp/useMcpConfiguration';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { canManageWorkspaceBilling } from '@/utils/subscription';

const ConnectionsPanel = lazy(() =>
  import('@/components/app/settings/ConnectionsPanel').then((module) => ({ default: module.ConnectionsPanel }))
);
const PlanPanel = lazy(() =>
  import('@/components/app/settings/PlanPanel').then((module) => ({ default: module.PlanPanel }))
);
const BillingPanel = lazy(() =>
  import('@/components/app/settings/BillingPanel').then((module) => ({ default: module.BillingPanel }))
);
const McpPanel = lazy(() => import('@/components/app/settings/mcp/McpPanel'));

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  onRequestOpen?: () => void;
}

export function SettingsDialog({ open, onClose, onRequestOpen }: SettingsDialogProps) {
  const { t } = useTranslation();
  const [search, setSearch] = useSearchParams();
  const workspaceId = useCurrentWorkspaceId();
  const userWorkspaceInfo = useUserWorkspaceInfo();
  const currentUser = useCurrentUserOptional();
  const isOfficialHosted = useIsOfficialHosted();
  // The app's auth layer runs the server-info loop this reads.
  const serverInfo = useServerInfoState();
  const mcpConfiguration = useMcpConfiguration();
  const mcpStatus = getMcpServerStatus(serverInfo);
  const [selectedItem, setSelectedItem] = useState<SettingMenuItem>(SettingMenuItem.ACCOUNT);
  const [mobileMenu, setMobileMenu] = useState(true);
  const [workersVisited, setWorkersVisited] = useState(false);
  const [workerDetail, setWorkerDetail] = useState(false);
  const workerPage = selectedItem === SettingMenuItem.WORKERS && workerDetail;
  const workerDraftDirty = useRef(false);
  const requestClose = useCallback(() => {
    if (workerDraftDirty.current && !window.confirm(t('workerSettings.closeDraftNotice'))) return false;
    workerDraftDirty.current = false;
    onClose();
    return true;
  }, [onClose, t]);

  useEffect(() => {
    if (!open) { setMobileMenu(true); setWorkersVisited(false); setWorkerDetail(false); workerDraftDirty.current = false; }
    else if (selectedItem === SettingMenuItem.WORKERS) setWorkersVisited(true);
  }, [open, selectedItem]);

  const currentWorkspace = useMemo(
    () => userWorkspaceInfo?.workspaces.find((workspace) => workspace.id === workspaceId),
    [userWorkspaceInfo?.workspaces, workspaceId]
  );
  // Billing exists only on the official cloud, and only the owner can change a workspace's plan.
  const showBilling = canManageWorkspaceBilling(currentWorkspace, currentUser?.uid, isOfficialHosted);
  const mcpBaseUrl = mcpConfiguration.status === 'configured' ? mcpConfiguration.baseUrl : undefined;
  const hasMcpEndpoint = mcpBaseUrl !== undefined;
  // A disabled deployment can still list and disconnect existing connections.
  const showAiApps = mcpStatus === 'license_required' || (mcpStatus !== undefined && hasMcpEndpoint);
  const aiAppsMissing = !showAiApps && (serverInfo.status === 'available' || serverInfo.status === 'unsupported');
  // Owners see how many AI app approval requests are waiting.
  const aiAppsPendingRequests = useMcpPendingRequestCount(
    workspaceId,
    open && hasMcpEndpoint && mcpStatus === 'enabled' && currentWorkspace?.role === Role.Owner
  );

  useEffect(() => {
    if (!showBilling && (selectedItem === SettingMenuItem.PLAN || selectedItem === SettingMenuItem.BILLING)) {
      setSelectedItem(SettingMenuItem.ACCOUNT);
    }
  }, [selectedItem, showBilling]);

  useEffect(() => {
    // While server-info loads, a `?setting=AI_APPS` deep link waits for the answer.
    if (aiAppsMissing && selectedItem === SettingMenuItem.AI_APPS) {
      setSelectedItem(SettingMenuItem.ACCOUNT);
    }
  }, [selectedItem, aiAppsMissing]);

  useEffect(() => {
    const item = search.get('setting');

    if (item) {
      const requested = Object.values(SettingMenuItem).find((value) => value === item) ?? SettingMenuItem.ACCOUNT;

      setMobileMenu(false);
      setSelectedItem(requested === SettingMenuItem.AI_APPS && aiAppsMissing ? SettingMenuItem.ACCOUNT : requested);
      onRequestOpen?.();
      setSearch((prev) => {
        prev.delete('setting');
        return prev;
      });
    }
  }, [search, setSearch, onRequestOpen, aiAppsMissing]);

  const handleImport = useCallback(() => {
    // Reuse the workspace importer after closing Settings so only one dialog owns focus.
    if (!requestClose()) return;
    setSearch((prev) => {
      const next = new URLSearchParams(prev);

      next.set('action', 'import');
      next.set('source', 'appflowy');
      return next;
    });
  }, [requestClose, setSearch]);

  return (
    <Dialog
      maxWidth={false}
      fullScreen={workerPage}
      aria-labelledby={workerPage ? 'worker-settings-title' : undefined}
      classes={{
        paper: workerPage
          ? '!m-0 !h-[100dvh] !max-h-[100dvh] !w-screen !max-w-full !rounded-none flex flex-col overflow-hidden bg-surface-primary'
          : selectedItem === SettingMenuItem.WORKERS
          ? '!m-0 !h-[94dvh] !max-h-[94dvh] !w-[min(96vw,1600px)] !max-w-[min(96vw,1600px)] max-md:!h-[100dvh] max-md:!max-h-[100dvh] max-md:!w-screen max-md:!max-w-full max-md:!rounded-none flex flex-row overflow-hidden bg-surface-primary'
          : '!m-0 !h-[min(760px,92vh)] !max-h-[92vh] !w-[min(1120px,96vw)] !max-w-[96vw] max-md:!h-[100dvh] max-md:!max-h-[100dvh] max-md:!w-screen max-md:!max-w-full max-md:!rounded-none flex flex-row overflow-hidden bg-surface-primary',
      }}
      open={open}
      onClose={requestClose}
      PaperProps={{ 'data-testid': 'settings-dialog' }}
    >
      {!workerPage && <div className={mobileMenu ? 'flex min-h-0 shrink-0 flex-col max-md:flex-1 md:flex' : 'hidden min-h-0 shrink-0 flex-col md:flex'}>
        <div className='flex items-center justify-between border-b border-border-primary px-4 py-3 md:hidden'>
          <h2 className='font-semibold text-text-primary'>{t('workerSettings.settingsMenu')}</h2>
          <Button variant='ghost' size='icon' aria-label={t('workerSettings.closeSettings')} onClick={requestClose}><X className='h-5 w-5' /></Button>
        </div>
        <SettingMenu
          onSelectItem={item => { setSelectedItem(item); setMobileMenu(false); }}
          selectedItem={selectedItem}
          showBilling={showBilling}
          showAiApps={showAiApps}
          aiAppsPendingRequests={aiAppsPendingRequests}
        />
      </div>}
      <div className={mobileMenu ? 'hidden min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:flex' : 'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'}>
        {!workerPage && <div className='flex items-center justify-between border-b border-border-primary px-3 py-2 md:hidden'>
          <Button variant='ghost' size='sm' onClick={() => setMobileMenu(true)}>
            <ArrowLeft aria-hidden='true' className='h-4 w-4 rtl:rotate-180' /> {t('workerSettings.settingsMenu')}
          </Button>
          <Button variant='ghost' size='icon' aria-label={t('workerSettings.closeSettings')} onClick={requestClose}><X className='h-5 w-5' /></Button>
        </div>}
        {selectedItem === SettingMenuItem.ACCOUNT && <AccountAppPanel />}
        {selectedItem === SettingMenuItem.PROFILE && <ProfilePanel />}
        {selectedItem === SettingMenuItem.MEMBERS && <MembersPanel />}
        {selectedItem === SettingMenuItem.MANAGE_DATA && <ManageDataPanel onImport={handleImport} />}
        {open && workspaceId && (selectedItem === SettingMenuItem.WORKERS || workersVisited) && (
          <div className={selectedItem === SettingMenuItem.WORKERS ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
            <WorkerSettingsPanel
              key={workspaceId}
              workspaceId={workspaceId}
              visible={selectedItem === SettingMenuItem.WORKERS}
              onClose={requestClose}
              onDirtyChange={dirty => { workerDraftDirty.current = dirty; }}
              onDetailChange={setWorkerDetail}
              onManageAIAccount={() => { setSelectedItem(SettingMenuItem.CONNECTIONS); setMobileMenu(false); }}
            />
          </div>
        )}
        {open && selectedItem === SettingMenuItem.CONNECTIONS && workspaceId && (
          <Suspense
            fallback={
              <div
                role='status'
                aria-label={t('settings.connections.loading')}
                className='flex h-full items-center justify-center'
              >
                <Progress variant='primary' />
              </div>
            }
          >
            <ConnectionsPanel key={workspaceId} workspaceId={workspaceId} />
          </Suspense>
        )}
        {open &&
          selectedItem === SettingMenuItem.AI_APPS &&
          workspaceId &&
          !aiAppsMissing &&
          (showAiApps ? (
            <Suspense fallback={<PanelFallback label={t('settings.mcp.loading')} />}>
              <McpPanel
                key={`${workspaceId}:${mcpStatus}:${mcpBaseUrl ?? ''}`}
                workspaceId={workspaceId}
                serverStatus={mcpStatus}
                hasMcpEndpoint={hasMcpEndpoint}
                onOpenConnections={() => setSelectedItem(SettingMenuItem.CONNECTIONS)}
              />
            </Suspense>
          ) : (
            <PanelFallback label={t('settings.mcp.loading')} />
          ))}
        {open && showBilling && selectedItem === SettingMenuItem.PLAN && workspaceId && (
          <Suspense fallback={<PanelFallback label={t('settings.planPage.title')} />}>
            <PlanPanel key={workspaceId} workspaceId={workspaceId} />
          </Suspense>
        )}
        {open && showBilling && selectedItem === SettingMenuItem.BILLING && workspaceId && (
          <Suspense fallback={<PanelFallback label={t('settings.billingPage.title')} />}>
            <BillingPanel key={workspaceId} workspaceId={workspaceId} />
          </Suspense>
        )}
      </div>
    </Dialog>
  );
}

function PanelFallback({ label }: { label: string }) {
  return (
    <div role='status' aria-label={label} className='flex h-full items-center justify-center'>
      <Progress variant='primary' />
    </div>
  );
}

export default SettingsDialog;
