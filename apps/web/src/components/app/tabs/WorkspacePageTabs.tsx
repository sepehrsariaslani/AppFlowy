import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';

import { ERROR_CODE } from '@/application/constants';
import { ViewService } from '@/application/services/domains';
import { isPermissionDeniedError, isRecordNotFoundError } from '@/application/utils/error-utils';
import { isDatabaseContainer, isDatabaseLayout, isSpaceView } from '@/application/view-utils';
import { ReactComponent as ArrowLeft } from '@/assets/icons/alt_arrow_left.svg';
import { ReactComponent as ArrowRight } from '@/assets/icons/alt_arrow_right.svg';
import { ReactComponent as CloseIcon } from '@/assets/icons/close.svg';
import { ReactComponent as PinIcon } from '@/assets/icons/code-block/pin.svg';
import { ReactComponent as PlusIcon } from '@/assets/icons/plus.svg';
import { ReactComponent as UndoIcon } from '@/assets/icons/undo.svg';
import { notify } from '@/components/_shared/notify';
import { findView } from '@/components/_shared/outline/utils';
import { AppNavigationContext } from '@/components/app/contexts/AppNavigationContext';
import { AppOutlineContext } from '@/components/app/contexts/AppOutlineContext';
import { AuthInternalContext } from '@/components/app/contexts/AuthInternalContext';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

import {
  activePageTab, addPageTab, adjacentPageTabId, closePageTab, currentTabRoute, discardPageFromSession,
  emptyTabSession, MAX_PAGE_TABS, movePageTab, PAGE_TAB_STATE_KEY, observePageRoute, pageTabHref, pinPageTab,
  readTabSession, reopenPageTab, routeFromLocation, sameTabRoute, selectPageTab,
  setPageTabCursor, writeTabSession, type PageTabSession, type TabRoute,
} from './pageTabSession';

const newId = () => `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const markerKey = PAGE_TAB_STATE_KEY;

export function WorkspacePageTabs() {
  const auth = useContext(AuthInternalContext);
  const account = auth?.userWorkspaceInfo?.userId;
  const workspace = auth?.currentWorkspaceId;
  if (!account || !workspace || !auth?.isAuthenticated) return null;
  return <ScopedPageTabs key={JSON.stringify([account, workspace])} account={account} workspace={workspace} />;
}

function ScopedPageTabs({ account, workspace }: { account: string; workspace: string }) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const navigation = useContext(AppNavigationContext);
  const outline = useContext(AppOutlineContext);
  const [session, setSession] = useState(() => readTabSession(account, workspace) ?? emptyTabSession());
  const sessionRef = useRef(session);
  const locationRef = useRef(location);
  locationRef.current = location;
  const mounted = useRef(true);
  const request = useRef(0);
  const draggingTab = useRef<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rawRoute = routeFromLocation(workspace, location.pathname, location.search);
  const routeView = rawRoute && (findView(outline?.outline ?? [], rawRoute.viewId) ??
    navigation?.breadcrumbs?.find((view) => view.view_id === rawRoute.viewId));
  const route = rawRoute && routeView && !isDatabaseContainer(routeView) && !isDatabaseLayout(routeView.layout)
    ? { viewId: rawRoute.viewId } : rawRoute;
  const rootLoading = (location.pathname === `/app/${workspace}` || location.pathname === `/app/${workspace}/`) &&
    navigation?.rootNavigationStatus === 'loading';
  const blocked = busy || rootLoading;
  const routeTabs = useRef(new Map<string, string>());
  const canRead = Boolean(route && route.viewId !== workspace && !isSpaceView(routeView) && !routeView?.extra?.is_hidden_space &&
    navigation?.viewId === route.viewId && navigation.objectPermissions?.[route.viewId]?.can_read &&
    !navigation.notFound && !navigation.viewHasBeenDeleted && !navigation.viewNoAccess);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; request.current += 1; };
  }, []);

  useEffect(() => {
    request.current += 1;
    draggingTab.current = null;
    setDropTarget(null);
    setBusy(false);
  }, [location]);

  const commit = (next: PageTabSession) => {
    sessionRef.current = next;
    setSession(next);
    writeTabSession(account, workspace, next);
  };

  // Root restoration can discard a bad saved page before this route is
  // confirmed. Read its latest local snapshot at the next route observation.
  useEffect(() => {
    if (!route) {
      if (!rootLoading) {
        const latest = readTabSession(account, workspace);
        if (latest) { sessionRef.current = latest; setSession(latest); }
      }
      return;
    }
    if (navigation?.viewId === route.viewId && (navigation.viewNoAccess || navigation.viewHasBeenDeleted)) {
      request.current += 1;
      setBusy(false);
      commit(discardPageFromSession(readTabSession(account, workspace) ?? sessionRef.current, route.viewId));
      return;
    }
    if (!canRead) return;
    const state = location.state as Record<string, unknown> | null;
    const marker = typeof state?.[markerKey] === 'string' ? state[markerKey] as string :
      navigationType === 'POP' ? routeTabs.current.get(location.key) : undefined;
    const current = readTabSession(account, workspace) ?? sessionRef.current;
    const next = observePageRoute(current, route, newId(), marker, navigationType === 'POP');
    if (next.activeId) {
      routeTabs.current.set(location.key, next.activeId);
      if (routeTabs.current.size > 200) {
        const oldest = routeTabs.current.keys().next().value;
        if (oldest) routeTabs.current.delete(oldest);
      }
    }
    if (next !== sessionRef.current) commit(next);
    // Route and authoritative access state are the observation inputs. Never
    // observe the old URL again just because pin/close changed the session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location, canRead, navigation?.viewNoAccess, navigation?.viewHasBeenDeleted, rootLoading, route?.databaseViewId]);

  const open = async (next: PageTabSession, historyStep?: -1 | 1) => {
    const initialTab = activePageTab(next);
    if (!initialTab || !currentTabRoute(initialTab) || blocked) return;
    const intent = ++request.current;
    const origin = locationRef.current;
    const snapshot = sessionRef.current;
    const originalRoute = currentTabRoute(activePageTab(snapshot));
    const stillCurrent = () => mounted.current && request.current === intent && locationRef.current === origin && sessionRef.current === snapshot;
    let cleaned = snapshot;
    let candidate = next;
    setBusy(true);
    try {
      while (stillCurrent()) {
        const tab = activePageTab(candidate);
        const target = currentTabRoute(tab);
        if (!tab || !target) break;
        // A saved route is not an access grant. Validate each candidate using
        // current metadata, and keep the existing route permission gate.
        let view: Awaited<ReturnType<typeof ViewService.refresh>> | undefined;
        try {
          view = await ViewService.refresh(workspace, target.viewId);
        } catch (error) {
          if (!stillCurrent()) return;
          if (!isRecordNotFoundError(error) && !isPermissionDeniedError(error) &&
              (error as { code?: number } | null)?.code !== ERROR_CODE.RECORD_DELETED) {
            if (cleaned !== snapshot) commit(cleaned);
            notify.error(t('pageTabs.openFailed'));
            return;
          }
        }
        if (!stillCurrent()) return;
        if (view && view.view_id === target.viewId && !view.deleted_at && !isSpaceView(view) &&
            !view.extra?.is_hidden_space && (!view.workspace_id || view.workspace_id === workspace)) {
          const safeTarget = target.databaseViewId && !isDatabaseContainer(view) && !isDatabaseLayout(view.layout)
            ? { viewId: target.viewId } : target;
          const safeSession = sameTabRoute(safeTarget, target) ? candidate : {
            ...candidate, tabs: candidate.tabs.map((item) => item.id === tab.id ? {
              ...item, history: item.history.map((entry, index) => index === item.cursor ? safeTarget : entry),
            } : item),
          };
          commit(safeSession);
          navigate(pageTabHref(workspace, safeTarget), { state: { [markerKey]: tab.id } });
          return;
        }

        // Prune confirmed unavailable destinations, not transient network
        // failures. Retry in the requested direction from the original page,
        // never from a cursor that was not actually visited.
        cleaned = discardPageFromSession(cleaned, target.viewId);
        const current = activePageTab(cleaned);
        if (!historyStep || !current || current.id !== initialTab.id ||
            !sameTabRoute(currentTabRoute(current), originalRoute)) break;
        const cursor = current.cursor + historyStep;
        if (cursor < 0 || cursor >= current.history.length) break;
        candidate = setPageTabCursor(cleaned, current.id, cursor);
      }
      if (!stillCurrent()) return;
      if (cleaned !== snapshot) commit(cleaned);
      notify.error(t('pageTabs.unavailable'));
    } finally {
      if (mounted.current && request.current === intent) setBusy(false);
    }
  };

  const move = (id: string, targetId?: string) => {
    if (blocked || !targetId) return;
    const next = movePageTab(sessionRef.current, id, targetId);
    if (next !== sessionRef.current) commit(next);
  };
  const moveBy = (id: string, step: -1 | 1) =>
    move(id, adjacentPageTabId(sessionRef.current, id, step));
  const clearDrag = () => {
    draggingTab.current = null;
    setDropTarget(null);
  };
  const canDrop = (targetId: string) => {
    const sourceId = draggingTab.current;
    return !blocked && !!sourceId && movePageTab(sessionRef.current, sourceId, targetId) !== sessionRef.current;
  };

  const active = activePageTab(session);
  const label = (entry?: TabRoute) => {
    const view = entry && (findView(outline?.outline ?? [], entry.viewId) ??
      (canRead && entry.viewId === route?.viewId ? navigation?.breadcrumbs?.find((item) => item.view_id === entry.viewId) : undefined));
    return view && !view.deleted_at && !view.extra?.is_hidden_space && !isSpaceView(view)
      ? view.name || t('menuAppHeader.defaultNewPageName') : t('pageTabs.page');
  };
  const rtl = i18n?.dir?.() === 'rtl';
  const Back = rtl ? ArrowRight : ArrowLeft;
  const Forward = rtl ? ArrowLeft : ArrowRight;

  // Non-page routes (trash, workspace index) must not become tab entries.
  if (!session.tabs.length && !route) return null;

  return (
    <nav dir={rtl ? 'rtl' : 'ltr'} aria-label={t('pageTabs.label')} className='flex min-h-9 w-full items-center gap-1 border-b border-border-primary bg-background-primary px-2 py-1 text-sm max-sm:min-h-11 md:sticky md:top-[48px] md:z-[90]'>
      <Button type='button' variant='ghost' size='icon-sm' className='max-sm:h-11 max-sm:w-11' aria-label={t('pageTabs.back')} title={t('pageTabs.back')}
        disabled={blocked || !active || active.cursor === 0} onClick={() => active && void open(setPageTabCursor(sessionRef.current, active.id, active.cursor - 1), -1)}><Back /></Button>
      <Button type='button' variant='ghost' size='icon-sm' className='max-sm:h-11 max-sm:w-11' aria-label={t('pageTabs.forward')} title={t('pageTabs.forward')}
        disabled={blocked || !active || active.cursor >= active.history.length - 1} onClick={() => active && void open(setPageTabCursor(sessionRef.current, active.id, active.cursor + 1), 1)}><Forward /></Button>
      <div className='flex min-w-0 flex-1 items-center gap-1 overflow-x-auto' role='group' aria-label={t('pageTabs.label')}>
        {session.tabs.map((tab) => {
          const title = label(currentTabRoute(tab));
          const selected = tab.id === session.activeId && sameTabRoute(route, currentTabRoute(tab));
          return (
            <div key={tab.id}
              className={`flex min-w-[100px] max-w-[250px] shrink-0 items-center gap-0.5 rounded-300 px-1 ${selected ? 'bg-fill-content-hover text-text-primary' : 'text-text-secondary'} ${dropTarget === tab.id ? 'ring-2 ring-border-primary' : ''}`}
              onDragOver={(event) => {
                if (!canDrop(tab.id)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setDropTarget(tab.id);
              }}
              onDragLeave={(event) => {
                if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                  setDropTarget((previous) => previous === tab.id ? null : previous);
                }
              }}
              onDrop={(event) => {
                if (!canDrop(tab.id)) return;
                event.preventDefault();
                if (draggingTab.current) move(draggingTab.current, tab.id);
                clearDrag();
              }}>
              <Button type='button' variant='ghost' size='sm' className='min-w-0 flex-1 justify-start focus-visible:ring-2 focus-visible:ring-border-primary max-sm:min-h-11' title={title} aria-pressed={selected}
                draggable={!blocked} aria-keyshortcuts='Alt+Shift+ArrowLeft Alt+Shift+ArrowRight'
                onDragStart={(event) => {
                  if (blocked) { event.preventDefault(); return; }
                  draggingTab.current = tab.id;
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('application/x-appflowy-page-tab', tab.id);
                }}
                onDragEnd={clearDrag}
                onKeyDown={(event) => {
                  if (blocked || event.nativeEvent.isComposing || !event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey ||
                    (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
                  event.preventDefault();
                  event.stopPropagation();
                  moveBy(tab.id, (event.key === 'ArrowLeft') === rtl ? 1 : -1);
                }}
                disabled={blocked} onClick={() => !selected && void open(selectPageTab(sessionRef.current, tab.id))}><span className='truncate'>{title}</span></Button>
              <DropdownMenu dir={rtl ? 'rtl' : 'ltr'}>
                <DropdownMenuTrigger asChild>
                  <Button type='button' variant='ghost' size='icon-sm' className='focus-visible:ring-2 focus-visible:ring-border-primary max-sm:h-11 max-sm:w-11'
                    disabled={blocked} aria-label={t('pageTabs.actions', { title })} title={t('pageTabs.actions', { title })}>…</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align='end' className='z-[100]'>
                  <DropdownMenuItem disabled={blocked || !adjacentPageTabId(session, tab.id, -1)} onSelect={() => moveBy(tab.id, -1)}>
                    <Back />{t('pageTabs.moveEarlier')}
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={blocked || !adjacentPageTabId(session, tab.id, 1)} onSelect={() => moveBy(tab.id, 1)}>
                    <Forward />{t('pageTabs.moveLater')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button type='button' variant='ghost' size='icon-sm' className='max-sm:h-11 max-sm:w-11' aria-pressed={tab.pinned} aria-label={t(tab.pinned ? 'pageTabs.unpin' : 'pageTabs.pin')} title={t(tab.pinned ? 'pageTabs.unpin' : 'pageTabs.pin')}
                disabled={blocked} onClick={() => commit(pinPageTab(sessionRef.current, tab.id))}><PinIcon className={tab.pinned ? 'text-text-action' : 'text-icon-secondary'} /></Button>
              <Button type='button' variant='ghost' size='icon-sm' className='max-sm:h-11 max-sm:w-11' aria-label={t('pageTabs.close')} title={t('pageTabs.close')}
                disabled={blocked || session.tabs.length <= 1} onClick={() => {
                  const next = closePageTab(sessionRef.current, tab.id);
                  if (next.activeId !== sessionRef.current.activeId) void open(next);
                  else commit(next);
                }}><CloseIcon /></Button>
            </div>
          );
        })}
      </div>
      <Button type='button' variant='ghost' size='icon-sm' className='max-sm:h-11 max-sm:w-11' aria-label={t('pageTabs.newTab')} title={t('pageTabs.newTab')}
        disabled={blocked || !canRead || !route || session.tabs.length >= MAX_PAGE_TABS}
        onClick={() => route && void open(addPageTab(sessionRef.current, newId(), route))}><PlusIcon /></Button>
      <Button type='button' variant='ghost' size='icon-sm' className='max-sm:h-11 max-sm:w-11' aria-label={t('pageTabs.reopen')} title={t('pageTabs.reopen')}
        disabled={blocked || !session.closed.length || session.tabs.length >= MAX_PAGE_TABS} onClick={() => void open(reopenPageTab(sessionRef.current))}><UndoIcon /></Button>
    </nav>
  );
}
