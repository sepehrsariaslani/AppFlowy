import { lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { useTranslation } from 'react-i18next';

import { ErrorType } from '@/application/utils/error-utils';
import { useOutlineDrawer } from '@/components/_shared/outline/outline.hooks';
import { AFScroller } from '@/components/_shared/scroller';
import { useAIChatContextOptional } from '@/components/ai-chat/AIChatProvider';
import { useAppViewId, useCurrentWorkspaceId, useOpenModalViewId, useViewErrorStatus } from '@/components/app/app.hooks';
import { ClientCompatibilityBanner } from '@/components/app/compatibility/ClientCompatibilityBanner';
import { ConnectBanner } from '@/components/app/ConnectBanner';
import { AppNavigationContext } from '@/components/app/contexts/AppNavigationContext';
import { AppHeader } from '@/components/app/header';
import { GoogleCalendarIntegration } from '@/components/app/integrations/GoogleCalendarIntegration';
import { getDrawerContentTransform } from '@/components/app/layout-direction';
import Main from '@/components/app/Main';
import SideBar from '@/components/app/SideBar';
import { RowPeekLayout } from '@/components/database/row-peek/RowPeekLayout';
import DeletedPageComponent from '@/components/error/PageHasBeenDeleted';
import RecordNotFound from '@/components/error/RecordNotFound';
import SomethingError from '@/components/error/SomethingError';
import { INLINE_COMMENT_DRAWER_WIDTH, useInlineCommentPanel } from '@/components/inline-comment/InlineCommentContext';
import { InlineCommentSidebar } from '@/components/inline-comment/InlineCommentSidebar';
import { useCustomBlockBuilder } from '@/components/workers/CustomBlockBuilderContext';
import { CustomPageBuilderContext, type CustomPageTarget, type PagePreview } from '@/components/workers/CustomPageBuilderContext';
import { getTextDirection } from '@/i18n/document-locale';

const AgentChatDrawer = lazy(() => import('@/components/app/agents/AgentStudio').then((module) => ({ default: module.AgentChatDrawer })));
const CustomPageBuilder = lazy(() => import('@/components/workers/CustomPageBuilder').then(module => ({ default: module.CustomPageBuilder })));
const AGENT_CHAT_DRAWER_MAX_WIDTH = 520;

function MainLayoutContent() {
  const { drawerOpened, drawerWidth, setDrawerWidth, toggleOpenDrawer } = useOutlineDrawer();
  const aiChatContext = useAIChatContextOptional();
  const navigation = useContext(AppNavigationContext);
  const chatViewDrawerOpen = aiChatContext?.drawerOpen ?? false;
  const openViewDrawerWidth = aiChatContext?.drawerWidth ?? 0;
  const [assistantChatOpen, setAssistantChatOpen] = useState(false);
  const [assistantChatId, setAssistantChatId] = useState<string>();
  const workspaceId = useCurrentWorkspaceId();
  useEffect(() => {
    const openChat = (event: Event) => {
      const detail = (event as CustomEvent<{workspace:string; chatId:string}>).detail;
      if (!detail || detail.workspace !== workspaceId || !detail.chatId) return;
      setAssistantChatId(detail.chatId);
      setAssistantChatOpen(true);
    };
    window.addEventListener('hambaft-open-agent-chat',openChat);
    return () => window.removeEventListener('hambaft-open-agent-chat',openChat);
  }, [workspaceId]);
  const [pageBuilder, setPageBuilder] = useState<CustomPageTarget>();
  const blockBuilder = useCustomBlockBuilder();
  const setActiveBuilderChat = blockBuilder?.setActiveChat;
  useEffect(() => {
    setActiveBuilderChat?.(assistantChatOpen ? assistantChatId : undefined);
  }, [assistantChatOpen,assistantChatId,setActiveBuilderChat]);
  const [installedPage, setInstalledPage] = useState<{ workspaceId: string; pageId: string; instanceId?: string }>();
  const [pagePreview, setPagePreview] = useState<PagePreview>();
  const openPageBuilder = useCallback((target: CustomPageTarget) => {
    if (blockBuilder && !blockBuilder.close()) return;
    setAssistantChatOpen(false);
    setPagePreview(undefined);
    navigation?.closePageModal?.();
    aiChatContext?.setDrawerOpen(false);
    setPageBuilder({...target,chatId:assistantChatOpen ? assistantChatId : target.chatId});
  }, [aiChatContext,navigation,blockBuilder,assistantChatOpen,assistantChatId]);
  const closePageBuilder = useCallback(() => { setPageBuilder(undefined); setPagePreview(undefined); }, []);
  const builderContext = useMemo(() => ({ target:pageBuilder, installed:installedPage, open:openPageBuilder,
    preview:pagePreview, setPreview:setPagePreview, close:closePageBuilder, markInstalled:setInstalledPage }),
  [pageBuilder,installedPage,pagePreview,openPageBuilder,closePageBuilder]);
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);
  const assistantChatDrawerWidth = assistantChatOpen ? Math.min(viewportWidth, AGENT_CHAT_DRAWER_MAX_WIDTH) : 0;
  // Panel-only subscription: comment/anchor/mutation updates must not re-render
  // the header and outline sidebar.
  const { isPanelOpen } = useInlineCommentPanel();

  useEffect(() => {
    const updateViewportWidth = () => setViewportWidth(window.innerWidth);

    window.addEventListener('resize', updateViewportWidth);
    return () => window.removeEventListener('resize', updateViewportWidth);
  }, []);

  useEffect(() => {
    if (chatViewDrawerOpen) setAssistantChatOpen(false);
  }, [chatViewDrawerOpen]);

  const openPageModalViewId = useOpenModalViewId();
  const viewId = useAppViewId();
  const previousView = useRef(viewId);
  const builderWidth = pageBuilder || blockBuilder?.target ? Math.min(viewportWidth, 520) : 0;

  useEffect(() => {
    if (pageBuilder && previousView.current === pageBuilder.pageId && viewId !== pageBuilder.pageId) closePageBuilder();
    previousView.current = viewId;
  }, [viewId,pageBuilder,closePageBuilder]);
  useEffect(() => {
    if (!blockBuilder?.target) return;
    setAssistantChatOpen(false);
    closePageBuilder();
    if (chatViewDrawerOpen) aiChatContext?.setDrawerOpen(false);
  }, [blockBuilder?.target,closePageBuilder,chatViewDrawerOpen,aiChatContext]);
  useEffect(() => {
    if (chatViewDrawerOpen) closePageBuilder();
  }, [chatViewDrawerOpen,closePageBuilder]);
  const { notFound, deleted, noAccess } = useViewErrorStatus();
  const { t, i18n } = useTranslation();
  const direction = getTextDirection(i18n.resolvedLanguage ?? i18n.language);

  const main = useMemo(() => {
    if (deleted) {
      return <DeletedPageComponent />;
    }

    if (noAccess) {
      return <RecordNotFound viewId={viewId} error={{ type: ErrorType.Forbidden, message: t('requestAccess.title') }} />;
    }

    return notFound ? <RecordNotFound isViewNotFound viewId={viewId} /> : <Main />;
  }, [deleted, noAccess, notFound, t, viewId]);

  const contentOffset = useMemo(() => {
    let diff = 0;

    if (drawerOpened) {
      diff = drawerWidth;
    }

    if (chatViewDrawerOpen) {
      diff += openViewDrawerWidth;
    }

    diff += assistantChatDrawerWidth + builderWidth;

    if (isPanelOpen) {
      diff += INLINE_COMMENT_DRAWER_WIDTH;
    }

    return diff;
  }, [assistantChatDrawerWidth, builderWidth, chatViewDrawerOpen, drawerOpened, drawerWidth, isPanelOpen, openViewDrawerWidth]);

  return (
    <CustomPageBuilderContext.Provider value={builderContext}><div className={'h-screen w-screen'}>
      <GoogleCalendarIntegration />
      <RowPeekLayout
        leftOffset={(drawerOpened && direction === 'ltr' ? drawerWidth : 0) + (isPanelOpen && direction === 'rtl' ? INLINE_COMMENT_DRAWER_WIDTH : 0)}
        rightOffset={(drawerOpened && direction === 'rtl' ? drawerWidth : 0) + builderWidth + (chatViewDrawerOpen ? openViewDrawerWidth : 0) + assistantChatDrawerWidth + (isPanelOpen && direction === 'ltr' ? INLINE_COMMENT_DRAWER_WIDTH : 0)}
        disabled={!!openPageModalViewId}
      >
        <AFScroller
          overflowXHidden
          overflowYHidden={false}
          style={{
            transform: getDrawerContentTransform(drawerOpened, drawerWidth, direction),
            width: `calc(100% - ${contentOffset}px)`,
            transition: 'width 0.2s ease-in-out, transform 0.2s ease-in-out',
          }}
          className={'appflowy-layout appflowy-scroll-container flex h-full transform flex-col bg-background-primary'}
        >
          <AppHeader
            onOpenDrawer={() => {
              toggleOpenDrawer(true);
            }}
            drawerWidth={drawerWidth}
            onCloseDrawer={() => {
              toggleOpenDrawer(false);
            }}
            openDrawer={drawerOpened}
            assistantPanelOpen={assistantChatOpen}
            onToggleAssistantPanel={() => {
              if (blockBuilder && !blockBuilder.close()) return;
              closePageBuilder();
              if (!assistantChatOpen) aiChatContext?.setDrawerOpen(false);
              setAssistantChatOpen((open) => !open);
            }}
          />
          <ConnectBanner />
          <ClientCompatibilityBanner />

          {!openPageModalViewId && (
            <div
              className={'sticky-header-overlay'}
              style={{
                width: '100%',
                position: 'sticky',
                top: 48,
                left: 0,
                right: 0,
                zIndex: 50,
              }}
            />
          )}

          <ErrorBoundary FallbackComponent={SomethingError} resetKeys={[viewId]}>
            {main}
          </ErrorBoundary>
        </AFScroller>
        <SideBar
          onResizeDrawerWidth={setDrawerWidth}
          drawerWidth={drawerWidth}
          drawerOpened={drawerOpened}
          toggleOpenDrawer={toggleOpenDrawer}
        />
        <InlineCommentSidebar
          // The page modal is a MUI dialog: the panel has to sit above it to stay
          // usable while commenting on a page opened in the modal.
          elevated={!!openPageModalViewId}
          rightOffset={chatViewDrawerOpen ? openViewDrawerWidth : assistantChatDrawerWidth}
          direction={direction}
        />
        {assistantChatOpen && <Suspense fallback={null}>
          <AgentChatDrawer
            chatId={assistantChatId}
            onChatIdChange={(id) => setAssistantChatId(id)}
            onClose={() => setAssistantChatOpen(false)}
          />
        </Suspense>}
        {pageBuilder && <Suspense fallback={null}>
          <CustomPageBuilder key={pageBuilder.workspaceId + ':' + pageBuilder.pageId} target={pageBuilder} onClose={closePageBuilder} />
        </Suspense>}
      </RowPeekLayout>
    </div></CustomPageBuilderContext.Provider>
  );
}

export default MainLayoutContent;
