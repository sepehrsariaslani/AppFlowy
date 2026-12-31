import { useCallback, useMemo, useState } from 'react';
import { FileText, Network } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { APP_EVENTS } from '@/application/constants';
import { ViewLayout } from '@/application/types';
import { canBeMoved, getViewUrl } from '@/application/view-utils';
import { ReactComponent as DeleteIcon } from '@/assets/icons/delete.svg';
import { ReactComponent as DuplicateIcon } from '@/assets/icons/duplicate.svg';
import { ReactComponent as LinkIcon } from '@/assets/icons/link.svg';
import { ReactComponent as LockIcon } from '@/assets/icons/lock.svg';
import { ReactComponent as MoveToIcon } from '@/assets/icons/move_to.svg';
import { ReactComponent as SearchIcon } from '@/assets/icons/search.svg';
import { ReactComponent as TimeIcon } from '@/assets/icons/time.svg';
import { ViewService, PageService } from '@/application/services/domains';
import { findView } from '@/components/_shared/outline/utils';
import { useAppOverlayContext } from '@/components/app/app-overlay/AppOverlayContext';
import { PageAIAction } from '@/components/app/view-actions/PageAIAction';
import { PageAppearanceMenu } from '@/components/app/view-actions/PageAppearanceMenu';
import { copyPageContents } from '@/components/app/view-actions/page-clipboard';
import {
  useRefreshOutline,
  useAppOutline,
  useAppView,
  useCurrentWorkspaceId,
  useLoadViewChildren,
  useEventEmitter,
} from '@/components/app/app.hooks';
import { useSyncInternal } from '@/components/app/contexts/SyncInternalContext';
import { copyTextToClipboard } from '@/utils/copy';
import {
  assertGenericDeepDuplicateIsSafe,
  FORM_DEEP_DUPLICATE_UNAVAILABLE_MESSAGE,
  isUnsafeFormDeepDuplicate,
} from '@/components/app/view-actions/formDuplicateSafety';
import MovePagePopover from '@/components/app/view-actions/MovePagePopover';
import { DocumentWidthMenu } from '@/components/app/view-actions/DocumentWidthMenu';
import {
  setPageDocumentViewMode,
  usePageDocumentViewMode,
} from '@/components/editor/components/mind-map/page-document-view-state';
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';

const DUPLICATE_PRE_SYNC_TIMEOUT_MS = 8000;

function MoreActionsContent({
  itemClicked,
  viewId,
  rowId,
  appearanceView,
  onOpenHistory,
  onFindAndReplace,
  canDuplicateActions = true,
  canEditActions = canDuplicateActions,
  canManageActions = true,
  canUsePageHistory = true,
  isLoadingActions = false,
}: {
  itemClicked?: () => void;
  onDeleted?: () => void;
  viewId: string;
  rowId?: string | null;
  appearanceView?: ReturnType<typeof useAppView>;
  onOpenHistory?: () => void;
  onFindAndReplace?: () => void;
  canDuplicateActions?: boolean;
  canEditActions?: boolean;
  canManageActions?: boolean;
  canUsePageHistory?: boolean;
  isLoadingActions?: boolean;
}) {
  const { t } = useTranslation();
  const { openDeleteModal, showBlockingLoader, hideBlockingLoader } = useAppOverlayContext();
  const workspaceId = useCurrentWorkspaceId();
  const eventEmitter = useEventEmitter();
  const view = useAppView(viewId);
  const pageView = appearanceView || view;
  const pageDocumentViewMode = usePageDocumentViewMode(viewId);
  const layout = view?.layout;
  const outline = useAppOutline();
  const parentViewId = view?.parent_view_id;
  const parentView = useMemo(() => {
    if (!parentViewId) return null;
    if (!outline) return null;

    return findView(outline, parentViewId) ?? null;
  }, [outline, parentViewId]);

  const refreshOutline = useRefreshOutline();
  const loadViewChildren = useLoadViewChildren();
  const { syncAllToServer } = useSyncInternal();
  const duplicateCopySuffix = useMemo(() => ` (${t('menuAppHeader.pageNameSuffix')})`, [t]);
  const formDuplicateUnavailable = isUnsafeFormDeepDuplicate(view);
  const handleDuplicateClick = useCallback(async () => {
    if (rowId) {
      eventEmitter?.emit(APP_EVENTS.ROW_PAGE_DUPLICATE, { rowId });
      itemClicked?.();
      return;
    }

    if (!workspaceId) return;
    itemClicked?.();
    // Show blocking loader to prevent user from interacting with the UI
    // (e.g., clicking on the duplicated page before it's fully created)
    showBlockingLoader(`${t('moreAction.duplicateView')}...`);
    try {
      await assertGenericDeepDuplicateIsSafe({
        workspaceId,
        viewId,
        knownView: view,
      });
      // Sync all collab documents to the server via HTTP API before duplicating
      // This is similar to desktop's collab_full_sync_batch - ensures the server
      // has the latest data before the duplicate operation
      await Promise.race([
        syncAllToServer(workspaceId),
        new Promise<void>((resolve) => {
          window.setTimeout(resolve, DUPLICATE_PRE_SYNC_TIMEOUT_MS);
        }),
      ]);
      await PageService.duplicate(workspaceId, viewId, {
        openAfterDuplicate: true,
        includeChildren: true,
        suffix: duplicateCopySuffix,
        source: 0,
      });
      void refreshOutline?.();
      // The bounded outline (depth=6) may not include deeply nested children.
      // Reload the parent view's children so the new duplicate appears in the sidebar.
      if (parentViewId) {
        ViewService.invalidateCache(workspaceId, parentViewId);
        void loadViewChildren?.(parentViewId);
      }

      itemClicked?.();
      // eslint-disable-next-line
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      hideBlockingLoader();
    }
  }, [
    workspaceId,
    rowId,
    eventEmitter,
    viewId,
    refreshOutline,
    loadViewChildren,
    parentViewId,
    itemClicked,
    t,
    syncAllToServer,
    showBlockingLoader,
    hideBlockingLoader,
    duplicateCopySuffix,
    view,
  ]);

  const [container, setContainer] = useState<HTMLElement | null>(null);
  const containerRef = useCallback((el: HTMLElement | null) => {
    setContainer(el);
  }, []);

  const isDocument = layout === ViewLayout.Document;
  const isLocked = !!view?.is_locked;
  const isPage = isDocument || Boolean(rowId);
  const canEditPage = canEditActions && !isLocked && !isLoadingActions;

  const handleCopyLink = useCallback(async () => {
    try {
      const link = rowId ? window.location.href : (pageView && getViewUrl(pageView, workspaceId)) || window.location.href;

      await copyTextToClipboard(link);
      toast.success(t('shareAction.copyLinkSuccess'));
      itemClicked?.();
    } catch {
      toast.error(t('shareAction.copyLinkFailed'));
    }
  }, [itemClicked, pageView, rowId, t, workspaceId]);

  const handleCopyContents = useCallback(async () => {
    try {
      await copyPageContents(viewId, rowId);
      toast.success(t('pageActions.copyContentSuccess'));
      itemClicked?.();
    } catch {
      toast.error(t('pageActions.copyContentError'));
    }
  }, [itemClicked, rowId, t, viewId]);

  const handleOpenInNewTab = useCallback(() => {
    const url = rowId ? window.location.href : (pageView && getViewUrl(pageView, workspaceId));

    if (!url) return;
    window.open(url, '_blank', 'noopener,noreferrer');
    itemClicked?.();
  }, [itemClicked, pageView, rowId, workspaceId]);

  const handleDelete = useCallback(() => {
    if (rowId) {
      eventEmitter?.emit(APP_EVENTS.ROW_PAGE_DELETE, { rowId });
      itemClicked?.();
      return;
    }

    openDeleteModal(viewId);
  }, [eventEmitter, itemClicked, openDeleteModal, rowId, viewId]);

  const handleToggleLock = useCallback(async () => {
    if (!workspaceId || !view) return;
    const next = !view.is_locked;

    try {
      await PageService.update(workspaceId, viewId, {
        name: view.name,
        icon: view.icon ?? undefined,
        is_locked: next,
      });
      void refreshOutline?.();
      toast.success(next ? t('lockPage.pageLockedToast') : t('lockPage.pageUnlockedToast'));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      toast.error(e.message);
    }
  }, [workspaceId, view, viewId, refreshOutline, t]);

  return (
    <DropdownMenuGroup>
      <div ref={containerRef} />
      <DropdownMenuItem data-testid='more-page-copy-link' onSelect={(event) => {
        event.preventDefault();
        void handleCopyLink();
      }}>
        <LinkIcon />
        {t('shareAction.copyLink')}
      </DropdownMenuItem>
      {isPage && (
        <DropdownMenuItem data-testid='more-page-copy-content' disabled={isLoadingActions} onSelect={(event) => {
          event.preventDefault();
          void handleCopyContents();
        }}>
          <span aria-hidden='true' className='w-5 text-center'>▣</span>
          {t('pageActions.copyContent')}
        </DropdownMenuItem>
      )}
      {isPage && pageView && (
        <PageAppearanceMenu
          view={pageView}
          workspaceId={workspaceId}
          rowId={rowId}
          disabled={!canEditPage}
          onSaved={() => {
            void refreshOutline?.();
            itemClicked?.();
          }}
        />
      )}
      {isDocument && !rowId && (
        <DropdownMenuItem
          data-testid='more-page-mind-map-toggle'
          onSelect={() => {
            setPageDocumentViewMode(viewId, pageDocumentViewMode === 'tree' ? 'text' : 'tree');
            itemClicked?.();
          }}
        >
          {pageDocumentViewMode === 'tree' ? <FileText aria-hidden='true' /> : <Network aria-hidden='true' />}
          {t(pageDocumentViewMode === 'tree' ? 'pageMindMap.returnToText' : 'pageMindMap.convertToTree')}
        </DropdownMenuItem>
      )}
      <PageAIAction view={pageView} disabled={!canEditActions || isLoadingActions} onClose={itemClicked} />
      <DropdownMenuItem data-testid='more-page-analytics-disabled' disabled title={t('pageActions.cloudFeatureUnavailable')}>
        <TimeIcon />
        <span className='flex flex-1 flex-col items-start'>
          <span>{t('pageActions.updatesAnalytics')}</span>
          <span className='text-xs text-text-tertiary'>{t('pageActions.cloudFeatureUnavailable')}</span>
        </span>
      </DropdownMenuItem>
      <DropdownMenuItem data-testid='more-page-suggest-edits-disabled' disabled title={t('pageActions.suggestEditsUnavailable')}>
        <span aria-hidden='true' className='w-5 text-center'>✎</span>
        <span className='flex flex-1 flex-col items-start'>
          <span>{t('pageActions.suggestEdits')}</span>
          <span className='text-xs text-text-tertiary'>{t('pageActions.suggestEditsUnavailable')}</span>
        </span>
      </DropdownMenuItem>
      <DropdownMenuItem data-testid='more-page-notify-disabled' disabled title={t('pageActions.notificationsUnavailable')}>
        <span aria-hidden='true' className='w-5 text-center'>♧</span>
        <span className='flex flex-1 flex-col items-start'>
          <span>{t('pageActions.notifyMe')}</span>
          <span className='text-xs text-text-tertiary'>{t('pageActions.notificationsUnavailable')}</span>
        </span>
      </DropdownMenuItem>
      {canEditActions && isDocument && (
        <>
          <DropdownMenuItem
            data-testid={'more-page-lock'}
            onSelect={(event) => {
              event.preventDefault();
              void handleToggleLock();
            }}
          >
            <LockIcon />
            <span className={'flex-1'}>{t('disclosureAction.lockPage')}</span>
            <Switch checked={isLocked} tabIndex={-1} aria-hidden className={'pointer-events-none'} />
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      )}
      {canEditActions && rowId && (
        <DropdownMenuItem data-testid='more-page-lock-disabled' disabled title={t('pageActions.rowLockUnavailable')}>
          <LockIcon />
          <span className='flex flex-1 flex-col items-start'>
            <span>{t('disclosureAction.lockPage')}</span>
            <span className='text-xs text-text-tertiary'>{t('pageActions.rowLockUnavailable')}</span>
          </span>
        </DropdownMenuItem>
      )}
      {canDuplicateActions && (
        <DropdownMenuItem
          data-testid={'more-page-duplicate'}
          className={`${layout === ViewLayout.AIChat ? 'hidden' : ''}`}
          disabled={formDuplicateUnavailable}
          title={formDuplicateUnavailable ? FORM_DEEP_DUPLICATE_UNAVAILABLE_MESSAGE : undefined}
          aria-label={formDuplicateUnavailable ? FORM_DEEP_DUPLICATE_UNAVAILABLE_MESSAGE : undefined}
          onSelect={formDuplicateUnavailable ? undefined : handleDuplicateClick}
        >
          <DuplicateIcon />
          {formDuplicateUnavailable
            ? t('form.duplicateUnavailable', 'Duplicate unavailable for Forms')
            : t('button.duplicate')}
        </DropdownMenuItem>
      )}
      {isLoadingActions && (
        <DropdownMenuItem data-testid='more-actions-permission-loading' disabled>
          <Progress variant='primary' />
          {t('loading')}
        </DropdownMenuItem>
      )}
      {canManageActions && container && !rowId && (
        <MovePagePopover
          viewId={viewId}
          onMoved={itemClicked}
          popoverContentProps={{
            side: 'right',
            align: 'start',
            container,
          }}
        >
          <DropdownMenuItem
            data-testid={'more-page-move-to'}
            onSelect={(e) => {
              e.preventDefault();
            }}
            disabled={!canBeMoved(view, parentView)}
          >
            <MoveToIcon />
            {t('disclosureAction.moveTo')}
          </DropdownMenuItem>
        </MovePagePopover>
      )}
      {canManageActions && rowId && (
        <DropdownMenuItem data-testid='more-page-move-to-disabled' disabled title={t('pageActions.rowMoveUnavailable')}>
          <MoveToIcon />
          <span className='flex flex-1 flex-col items-start'>
            <span>{t('disclosureAction.moveTo')}</span>
            <span className='text-xs text-text-tertiary'>{t('pageActions.rowMoveUnavailable')}</span>
          </span>
        </DropdownMenuItem>
      )}

      {isPage && (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger data-testid='more-page-more'>
            <span aria-hidden='true' className='w-5 text-center'>···</span>
            {t('pageActions.more')}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {isDocument && onFindAndReplace && (
              <DropdownMenuItem data-testid='more-page-find-and-replace' onSelect={(event) => {
                event.preventDefault();
                onFindAndReplace();
              }}>
                <SearchIcon />
                {t('shareAction.findAndReplace')}
              </DropdownMenuItem>
            )}
            {isDocument && pageView && workspaceId && (
              <DocumentWidthMenu view={pageView} workspaceId={workspaceId} disabled={!canEditPage} onSaved={itemClicked} />
            )}
            <DropdownMenuItem data-testid='more-page-open-new-tab' onSelect={(event) => {
              event.preventDefault();
              handleOpenInNewTab();
            }}>
              <span aria-hidden='true' className='w-5 text-center'>↗</span>
              {t('pageActions.openNewTab')}
            </DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )}

      {canManageActions && (
        <DropdownMenuItem
          data-testid='view-action-delete'
          variant={'destructive'}
          onSelect={handleDelete}
        >
          <DeleteIcon />
          {rowId ? t('pageActions.moveToTrash') : t('button.delete')}
        </DropdownMenuItem>
      )}

      {canUsePageHistory && isDocument && onOpenHistory && (
        <DropdownMenuItem
          data-testid='more-page-version-history'
          onSelect={(event) => {
            event.preventDefault();
            onOpenHistory();
            itemClicked?.();
          }}
        >
          <TimeIcon />
          {t('versionHistory.versionHistory')}
        </DropdownMenuItem>
      )}
      {canUsePageHistory && rowId && (
        <DropdownMenuItem data-testid='more-page-row-history-disabled' disabled title={t('pageActions.rowHistoryUnavailable')}>
          <TimeIcon />
          <span className='flex flex-1 flex-col items-start'>
            <span>{t('versionHistory.versionHistory')}</span>
            <span className='text-xs text-text-tertiary'>{t('pageActions.rowHistoryUnavailable')}</span>
          </span>
        </DropdownMenuItem>
      )}
    </DropdownMenuGroup>
  );
}

export default MoreActionsContent;
