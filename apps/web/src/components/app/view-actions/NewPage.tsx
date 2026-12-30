import { Button } from '@mui/material';
import { SquarePlus } from 'lucide-react';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ViewLayout } from '@/application/types';
import LoadingDots from '@/components/_shared/LoadingDots';
import { NormalModal } from '@/components/_shared/modal';
import { notify } from '@/components/_shared/notify';
import {
  useAppOperations,
  useAppOutline,
  useCurrentWorkspaceId,
  useEnsureViewVisibleInOutline,
  useOpenPageModal,
} from '@/components/app/app.hooks';
import { AppOperationsContext } from '@/components/app/contexts/AppOperationsContext';
import { useCustomPageBuilder } from '@/components/workers/CustomPageBuilderContext';
import SpaceList from '@/components/publish/header/duplicate/SpaceList';
import { sidebarNavigationItem } from '@/components/app/sidebar-navigation';
import { Log } from '@/utils/log';

const CREATE_SPACE_INITIAL_PAGE = { layout: ViewLayout.Document };
const CREATE_SPACE_DIALOG_LOAD_ERROR = 'Unable to load the Create Space dialog. Please try again.';

type CreateSpaceModalType = (typeof import('@/components/app/view-actions/CreateSpaceModal'))['default'];

function CreateSpaceLoading({
  cancelLabel,
  loadingLabel,
  onClose,
}: {
  cancelLabel: string;
  loadingLabel: string;
  onClose: () => void;
}) {
  return (
    <div
      aria-label={loadingLabel}
      aria-modal='true'
      className='fixed inset-0 z-[9999] flex items-center justify-center bg-black/50'
      data-testid='new-page-create-space-loading'
      role='dialog'
    >
      <div className='flex min-w-64 flex-col items-center gap-4 rounded-lg bg-bg-body p-6 shadow-lg'>
        <LoadingDots />
        <span aria-live='polite' className='text-sm text-text-secondary'>
          {loadingLabel}
        </span>
        <Button
          data-testid='new-page-create-space-loading-cancel'
          onClick={onClose}
          size='small'
          variant='outlined'
        >
          {cancelLabel}
        </Button>
      </div>
    </div>
  );
}

function NewPage({ mobileNav = false }: { mobileNav?: boolean } = {}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [createSpaceOpen, setCreateSpaceOpen] = useState(false);
  const [CreateSpaceModal, setCreateSpaceModal] = useState<CreateSpaceModalType | null>(null);
  const [selectedSpaceId, setSelectedSpaceId] = useState('');
  const addingPageRef = useRef(false);
  const pageOpenSequenceRef = useRef(0);
  const outline = useAppOutline();
  const spaceList = useMemo(() => {
    if (!outline) return [];

    return outline.map((view) => ({
      id: view.view_id,
      extra: JSON.stringify(view.extra),
      name: view.name,
      isPrivate: view.is_private,
    }));
  }, [outline]);

  const { addPage } = useAppOperations();
  const workspaceId = useCurrentWorkspaceId();
  const builder = useCustomPageBuilder();
  const operations = useContext(AppOperationsContext);
  const openPageModal = useOpenPageModal();
  const ensureViewVisibleInOutline = useEnsureViewVisibleInOutline();

  const invalidatePendingPageOpen = useCallback(() => {
    pageOpenSequenceRef.current += 1;
  }, []);

  useEffect(
    () => () => {
      invalidatePendingPageOpen();
    },
    [invalidatePendingPageOpen]
  );

  const closeFlow = useCallback(() => {
    if (addingPageRef.current) return;
    invalidatePendingPageOpen();
    setCreateSpaceOpen(false);
    setOpen(false);
  }, [invalidatePendingPageOpen]);

  const handleAddPage = useCallback(
    async (parentId: string, custom = false) => {
      if (addingPageRef.current || !addPage || (custom ? !builder || !workspaceId || !operations : !openPageModal)) return;
      const pageOpenSequence = ++pageOpenSequenceRef.current;

      addingPageRef.current = true;
      setLoading(true);
      try {
        // Append after the last child so the new page appears at the bottom.
        const parentSpace = outline?.find((view) => view.view_id === parentId);
        const lastChild = parentSpace?.children?.[parentSpace.children.length - 1];

        Log.debug('[handleAddPage]', { parentId, layout: ViewLayout.Document, prev_view_id: lastChild?.view_id });
        const response = await addPage(parentId, {
          layout: ViewLayout.Document,
          prev_view_id: lastChild?.view_id,
        });

        if (pageOpenSequence !== pageOpenSequenceRef.current) return;
        if (custom && builder && workspaceId && operations) {
          await operations.toView(response.view_id);
          if (pageOpenSequence !== pageOpenSequenceRef.current) return;
          builder.open({workspaceId,pageId:response.view_id});
        } else openPageModal?.(response.view_id);
        setOpen(false);
      } catch (error) {
        if (pageOpenSequence !== pageOpenSequenceRef.current) return;
        notify.error(error instanceof Error ? error.message : String(error));
      } finally {
        if (pageOpenSequence === pageOpenSequenceRef.current) {
          addingPageRef.current = false;
          setLoading(false);
        }
      }
    },
    [addPage, openPageModal, outline, builder, workspaceId, operations]
  );

  const openCreateSpace = useCallback(() => {
    if (addingPageRef.current) return;
    invalidatePendingPageOpen();
    setCreateSpaceOpen(true);
  }, [invalidatePendingPageOpen]);

  useEffect(() => {
    if (!open || !createSpaceOpen || CreateSpaceModal) return;
    let cancelled = false;

    void import('@/components/app/view-actions/CreateSpaceModal')
      .then((module) => {
        if (!cancelled) setCreateSpaceModal(() => module.default);
      })
      .catch(() => {
        if (cancelled) return;
        notify.error(CREATE_SPACE_DIALOG_LOAD_ERROR);
        closeFlow();
      });

    return () => {
      cancelled = true;
    };
  }, [CreateSpaceModal, closeFlow, createSpaceOpen, open]);

  const handleSpaceCreated = useCallback(
    async (_spaceId: string, initialPageId?: string) => {
      const pageOpenSequence = ++pageOpenSequenceRef.current;

      setCreateSpaceOpen(false);
      setOpen(false);
      if (!initialPageId) return;

      // The creation response can arrive before the folder projection reaches
      // the current outline. Hydrate the exact child ID before opening it so
      // ViewModal starts with authoritative metadata for the created document.
      try {
        await ensureViewVisibleInOutline?.(initialPageId);
      } catch (error) {
        Log.warn('[NewPage] Failed to hydrate a newly created page in the outline', {
          initialPageId,
          error,
        });
      }

      if (pageOpenSequence !== pageOpenSequenceRef.current) return;
      openPageModal?.(initialPageId);
    },
    [ensureViewVisibleInOutline, openPageModal]
  );

  const openFlow = useCallback(() => {
    if (addingPageRef.current) return;
    invalidatePendingPageOpen();
    setCreateSpaceOpen(false);
    setOpen(true);
  }, [invalidatePendingPageOpen]);

  return (
    <>
      <button
        type='button'
        data-haf-analytics-target={mobileNav ? 'create-page-mobile' : 'create-page-sidebar'}
        data-testid='new-page-button'
        aria-label={mobileNav ? t('mobileNavigation.newPage') : undefined}
        onClick={openFlow}
        className={mobileNav
          ? 'flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-full text-text-secondary hover:bg-fill-content-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-theme-thick'
          : sidebarNavigationItem(false, 'text-text-primary')}
      >
        <SquarePlus aria-hidden='true' className={mobileNav ? 'h-5 w-5 shrink-0' : 'h-5 w-5 shrink-0'} />
        <span className={mobileNav ? 'max-w-full truncate text-[11px] leading-4' : undefined}>
          {mobileNav ? t('mobileNavigation.newPage') : t('newPageText')}
        </span>
      </button>
      <NormalModal
        data-testid='new-page-modal'
        okText={t('button.add')}
        title={t('publish.duplicateTitle')}
        open={open && !createSpaceOpen}
        onClose={closeFlow}
        classes={{ container: 'items-start max-md:mt-auto max-md:items-center mt-[10%] ' }}
        onOk={() => {
          void handleAddPage(selectedSpaceId);
        }}
        okButtonProps={{
          disabled: !selectedSpaceId || loading,
        }}
        okLoading={loading}
      >
        <SpaceList
          loading={false}
          spaceList={spaceList}
          value={selectedSpaceId}
          onChange={setSelectedSpaceId}
          title={
            <div className='flex items-center text-sm text-text-secondary'>
              {t('publish.addTo')}
              {` ${t('web.or')} `}
              <Button
                data-testid='new-page-create-space-button'
                disabled={loading}
                onClick={openCreateSpace}
                size='small'
                className='mx-1 text-sm'
              >
                {t('space.createNewSpace')}
              </Button>
            </div>
          }
        />
        {builder && <Button data-testid='new-custom-page-button' variant='outlined' disabled={!selectedSpaceId || loading || !workspaceId}
          onClick={() => void handleAddPage(selectedSpaceId,true)}>{t('workerPlatform.customPage')}</Button>}
      </NormalModal>
      {open && createSpaceOpen ? (
        CreateSpaceModal ? (
          <CreateSpaceModal
            open
            initialPage={CREATE_SPACE_INITIAL_PAGE}
            onClose={closeFlow}
            onCreated={handleSpaceCreated}
          />
        ) : (
          <CreateSpaceLoading
            cancelLabel={t('button.cancel')}
            loadingLabel={t('loading')}
            onClose={closeFlow}
          />
        )
      ) : null}
    </>
  );
}

export default NewPage;
