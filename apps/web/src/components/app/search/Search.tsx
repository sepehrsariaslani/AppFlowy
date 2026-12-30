import { Dialog, InputBase } from '@mui/material';
import { lazy, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { View, ViewLayout } from '@/application/types';
import { ReactComponent as CloseIcon } from '@/assets/icons/close.svg';
import { ReactComponent as SearchIcon } from '@/assets/icons/search.svg';
import { notify } from '@/components/_shared/notify';
import { buildInitialAIChatSettings } from '@/components/ai-chat/chat-settings';
import { isSpaceView } from '@/components/ai-chat/rag-scope';
import type { AIChatRagSource } from '@/components/ai-chat/rag-scope';
import {
  useAIEnabled,
  useAppOperations,
  useAppOutline,
  useAppRecent,
  useAppViewId,
  useCurrentWorkspaceId,
  useToView,
} from '@/components/app/app.hooks';
import RecentViews from '@/components/app/search/RecentViews';
import { AuthInternalContext } from '@/components/app/contexts/AuthInternalContext';
import ViewList from '@/components/app/search/ViewList';
import TitleMatch from '@/components/app/search/TitleMatch';
import { SearchFilterControls } from './SearchFilterControls';
import { SearchPreviewContext } from './SearchPreviewContext';
import { defaultSearchFilters, hasSearchFilters, type SearchFilters } from './search-filters';
import { findAncestors } from '@/components/chat/lib/views';
import { useAuthenticatedUserIdOptional } from '@/components/main/app.hooks';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { getErrorMessage } from '@/utils/errors';
import { createHotkey, createHotKeyLabel, HOT_KEY_NAME } from '@/utils/hotkeys';

const RecentOverviews = lazy(() => import('@/components/app/search/RecentOverviews'));
const BestMatch = lazy(() => import('@/components/app/search/BestMatch'));
const CrossWorkspaceSearch = lazy(() => import('@/components/app/search/CrossWorkspaceSearch'));

function getFallbackAIChatParent(outline: View[] | undefined) {
  if (!outline?.length) return;

  return outline.find(isSpaceView) || outline[0];
}

export function Search({ mobileNav = false }: { mobileNav?: boolean } = {}) {
  const [open, setOpen] = useState<boolean>(false);
  const [showPreview, setShowPreview] = useState(true);
  const { t } = useTranslation();
  const [searchValue, setSearchValue] = useState<string>('');
  const [searchMode, setSearchMode] = useState<'all' | 'title'>('all');
  const [allWorkspaces, setAllWorkspaces] = useState(false);
  const auth = useContext(AuthInternalContext);
  const workspaces = useMemo(() => Array.from(new Map((auth?.userWorkspaceInfo?.workspaces ?? []).map(workspace => [workspace.id, workspace])).values()), [auth?.userWorkspaceInfo?.workspaces]);
  const crossWorkspace = allWorkspaces && workspaces.length > 1 && Boolean(auth?.isAuthenticated);
  const [filters, setFilters] = useState<SearchFilters>(defaultSearchFilters);
  const filtered = hasSearchFilters(filters);
  const [queryStartedAt, setQueryStartedAt] = useState<number>();
  const [hasRecentTopics, setHasRecentTopics] = useState(false);
  const [composing, setComposing] = useState(false);
  const [submittedWorkspace, setSubmittedWorkspace] = useState<string>();
  const [askingAI, setAskingAI] = useState<boolean>(false);
  const outline = useAppOutline();
  const currentViewId = useAppViewId();
  const accountId = useAuthenticatedUserIdOptional();
  const currentWorkspaceId = useCurrentWorkspaceId();
  const aiEnabled = useAIEnabled();
  const { addPage } = useAppOperations();
  const toView = useToView();
  const handleClose = useCallback(() => {
    setOpen(false);
    setSearchValue('');
    setSearchMode('all');
    setAllWorkspaces(false);
    setFilters(defaultSearchFilters);
    setSubmittedWorkspace(undefined);
    setComposing(false);
  }, []);

  useLayoutEffect(() => {
    setSubmittedWorkspace(undefined);
  }, [accountId, currentWorkspaceId, aiEnabled]);

  useLayoutEffect(() => {
    setFilters(defaultSearchFilters);
    setAllWorkspaces(false);
  }, [accountId, currentWorkspaceId]);

  const resetOverviewSubmission = useCallback(() => setSubmittedWorkspace(undefined), []);

  const handleAskAI = useCallback(
    async (query: string, sources?: AIChatRagSource[]) => {
      if (!aiEnabled || !addPage || !currentWorkspaceId) return;

      setAskingAI(true);
      try {
        const [{ ChatRequest }, { getAxiosInstance }] = await Promise.all([
          import('@/components/chat/request'),
          import('@/application/services/js-services/http'),
        ]);
        const axiosInstance = getAxiosInstance();

        if (!axiosInstance) {
          throw new Error('Missing axios instance');
        }

        const scopeRequest = new ChatRequest(currentWorkspaceId, currentViewId, axiosInstance);
        let parentViewId: string | undefined;

        if (currentViewId) {
          const navigation = await scopeRequest.getViewNavigation(currentViewId);
          const currentPath = findAncestors([navigation], currentViewId);

          // Shared/private navigation can intentionally omit inaccessible space
          // ancestors. In that case the visible navigation root is the only
          // authoritative scope we can attach the new chat beneath.
          parentViewId = currentPath?.find(isSpaceView)?.view_id || currentPath?.[0]?.view_id;
        } else {
          parentViewId = getFallbackAIChatParent(outline)?.view_id;
        }

        if (!parentViewId) {
          notify.error(t('search.createAIChatFailed', { defaultValue: 'Unable to create an AI chat here' }));
          return;
        }

        const scopedParent = await scopeRequest.fetchCompleteView(parentViewId, true);
        const created = await addPage(scopedParent.view_id, {
          layout: ViewLayout.AIChat,
          name: query || t('chat.newChat', { defaultValue: 'New chat' }),
          prev_view_id: scopedParent.children?.[scopedParent.children.length - 1]?.view_id,
        });
        let settingsError: unknown;

        try {
          const request = new ChatRequest(currentWorkspaceId, created.view_id, axiosInstance);
          const initialSettings = buildInitialAIChatSettings({ parent: scopedParent, query, sources });

          if (Object.keys(initialSettings).length > 0) {
            await request.updateChatSettings(initialSettings);
          }
        } catch (error) {
          settingsError = error;
        }

        if (settingsError) {
          notify.error(
            t('search.updateAIChatSettingsFailed', {
              defaultValue: 'AI chat was created, but the context could not be attached',
            })
          );
        }

        await toView(created.view_id);
        handleClose();
      } catch (error) {
        notify.error(getErrorMessage(error));
      } finally {
        setAskingAI(false);
      }
    },
    [addPage, aiEnabled, currentViewId, currentWorkspaceId, handleClose, outline, t, toView]
  );

  const onKeyDown = useCallback((e: KeyboardEvent) => {
    switch (true) {
      case createHotkey(HOT_KEY_NAME.SEARCH)(e):
        e.preventDefault();
        setOpen(true);
        break;
      default:
        break;
    }
  }, []);

  useEffect(() => {
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [onKeyDown]);

  const { recentViews, loadRecentViews } = useAppRecent();
  const [loadingRecentViews, setLoadingRecentViews] = useState<boolean>(false);

  useEffect(() => {
    if (!open) return;
    void (async () => {
      setLoadingRecentViews(true);
      await loadRecentViews?.();
      setLoadingRecentViews(false);
    })();
  }, [loadRecentViews, open]);

  return (
    <>
      {mobileNav ? (
        <button
          type='button'
          data-haf-analytics-target='search-mobile'
          aria-label={t('mobileNavigation.search')}
          onClick={() => setOpen(true)}
          className='flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-full text-text-secondary hover:bg-fill-content-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-theme-thick'
        >
          <SearchIcon aria-hidden='true' className='h-5 w-5 shrink-0' />
          <span className='max-w-full truncate text-[11px] leading-4'>{t('mobileNavigation.search')}</span>
        </button>
      ) : (
        <Tooltip delayDuration={1000}>
          <TooltipTrigger asChild>
          <button
            type='button'
            data-haf-analytics-target='search-sidebar'
            onClick={() => setOpen(true)}
            className='mb-2 flex min-h-9 w-full items-center gap-2 rounded-lg border border-border-primary px-2.5 text-start text-sm text-text-secondary transition-colors hover:border-border-primary-hover hover:bg-fill-content-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-theme-thick [@media(pointer:coarse)]:min-h-[44px]'
          >
            <SearchIcon className='h-4 w-4 shrink-0' />
            <span className='min-w-0 flex-1 truncate'>{t('button.search')}</span>
            <kbd dir='ltr' className='shrink-0 rounded bg-fill-content-hover px-1.5 py-0.5 text-xs'>{createHotKeyLabel(HOT_KEY_NAME.SEARCH)}</kbd>
          </button>
          </TooltipTrigger>
          <TooltipContent side='right'>
            <div className={'flex flex-col gap-1'}>
              <span>{t('search.sidebarSearchIcon')}</span>
              <div className={'text-text-secondary'}>{createHotKeyLabel(HOT_KEY_NAME.SEARCH)}</div>
            </div>
          </TooltipContent>
        </Tooltip>
      )}

      <Dialog
        aria-label={t('navigationSearch.dialogLabel')}
        maxWidth={false}
        open={open}
        onClose={handleClose}
        classes={{
          container: 'items-start max-md:mt-auto max-md:items-center mt-[10%]',
          paper: 'overflow-y-auto w-[960px] max-w-[calc(100vw-32px)] max-h-[85dvh] max-md:mx-4 rounded-xl',
        }}
      >
        <form
          className='flex w-full gap-2 border-b border-line-default p-4'
          onSubmit={(event) => {
            event.preventDefault();
            if (searchMode === 'all' && !crossWorkspace && !filtered && !composing && searchValue.trim()) setSubmittedWorkspace(currentWorkspaceId);
          }}
          onCompositionStart={() => {
            setComposing(true);
            setSubmittedWorkspace(undefined);
          }}
          onCompositionEnd={() => {
            setComposing(false);
            setQueryStartedAt(performance.now());
          }}
          onKeyDown={(event) => {
            // Keep the ranked topic buttons reachable before Recent's document-level Tab shortcut.
            if (event.key === 'Tab' && hasRecentTopics && !searchValue.trim()) event.stopPropagation();
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || composing) {
              event.stopPropagation();
              // Some IMEs end composition just before dispatching their confirmation key.
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
            }
          }}
        >
          <div className={'flex w-full items-center gap-4'}>
            <SearchIcon className={'mr-[1px] h-5 w-5 opacity-60'} />

            <InputBase
              value={searchValue}
              onChange={(e) => {
                setQueryStartedAt(performance.now());
                setSubmittedWorkspace(undefined);
                setSearchValue(e.target.value);
              }}
              autoFocus={true}
              className={'flex-1'}
              fullWidth={true}
              placeholder={t('searchLabel')}
            />
            <button
              type='button'
              aria-label={t('navigationSearch.clear')}
              style={{ visibility: searchValue ? 'visible' : 'hidden' }}
              className='flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-text-secondary hover:bg-fill-content-hover focus-visible:ring-2 focus-visible:ring-border-primary'
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.preventDefault();
                setSubmittedWorkspace(undefined);
                setSearchValue('');
              }}
            >
              <CloseIcon className={'h-3 w-3'} />
            </button>
            <button type='button' aria-label={t('navigationSearch.togglePreview')} aria-pressed={showPreview} className='hidden rounded px-2 py-1 text-xs text-text-secondary hover:bg-fill-content-hover md:block' onClick={() => setShowPreview((value) => !value)}>{t('navigationSearch.preview')}</button>
            <Button type='submit' size='sm' disabled={searchMode === 'title' || crossWorkspace || filtered || !searchValue.trim() || composing}>
              {t('button.search')}
            </Button>
          </div>
        </form>
        {workspaces.length > 1 && auth?.isAuthenticated && (
          <div className='flex flex-wrap items-center gap-2 border-b border-line-default px-4 py-2' role='group' aria-label={t('navigationSearch.workspaceScope')}>
            {[false, true].map(all => <Button key={String(all)} type='button' variant={crossWorkspace === all ? 'outline' : 'ghost'} size='sm'
              aria-pressed={crossWorkspace === all} onClick={() => {
                setAllWorkspaces(all);
                setSearchMode('all');
                setFilters(defaultSearchFilters);
                setSubmittedWorkspace(undefined);
              }}>{t(all ? 'navigationSearch.allWorkspaces' : 'navigationSearch.currentWorkspace')}</Button>)}
          </div>
        )}
        {!crossWorkspace && <div className='flex flex-wrap items-center gap-2 border-b border-line-default px-4 py-2' role='group' aria-label={t('navigationSearch.mode')}>
          {(['all', 'title'] as const).map((mode) => (
            <Button key={mode} type='button' variant={searchMode === mode ? 'outline' : 'ghost'} size='sm'
              aria-pressed={searchMode === mode} className='max-sm:min-h-11 focus-visible:ring-2 focus-visible:ring-border-primary'
              onClick={() => {
                setSubmittedWorkspace(undefined);
                setSearchMode(mode);
              }}>
              {t(mode === 'all' ? 'navigationSearch.all' : 'navigationSearch.title')}
            </Button>
          ))}
          {searchMode === 'title' && (
            <span className='text-xs text-text-secondary'>{t('navigationSearch.loadedPagesHint')}</span>
          )}
        </div>}
        {!crossWorkspace && <SearchFilterControls key={JSON.stringify([accountId, currentWorkspaceId])} filters={filters}
          outline={outline ?? []} workspace={currentWorkspaceId} onChange={next => {
            setSubmittedWorkspace(undefined);
            setFilters(next);
          }} />}
        <SearchPreviewContext.Provider value={showPreview}>
        {composing ? null : crossWorkspace ? (
          <Suspense fallback={<ViewList loading title={t('navigationSearch.allWorkspaces')} onClose={handleClose} />}>
            <CrossWorkspaceSearch key={JSON.stringify([accountId, currentWorkspaceId, searchValue.trim(), workspaces.map(workspace => workspace.id)])}
              query={searchValue.trim()} workspaces={workspaces} onClose={handleClose} />
          </Suspense>
        ) : searchMode === 'title' || (filtered && !searchValue.trim()) ? (
          <TitleMatch key={JSON.stringify(['title-match', accountId, currentWorkspaceId])} searchValue={searchValue} filters={filters} onClose={handleClose} />
        ) : !searchValue.trim() ? (
          <>
            {open && aiEnabled && accountId && currentWorkspaceId && (
              <Suspense fallback={null}>
                <RecentOverviews
                  key={`${accountId}:${currentWorkspaceId}`}
                  workspaceId={currentWorkspaceId}
                  onAvailabilityChange={setHasRecentTopics}
                  onClose={handleClose}
                />
              </Suspense>
            )}
            <RecentViews loading={loadingRecentViews} recentViews={recentViews} onClose={handleClose} />
          </>
        ) : (
          <Suspense fallback={<ViewList loading title={t('commandPalette.bestMatches')} onClose={handleClose} />}>
            <BestMatch
              key={accountId}
              askingAI={askingAI}
              queryStartedAt={queryStartedAt}
              searchValue={searchValue}
              filters={filters}
              submitted={!filtered && Boolean(currentWorkspaceId && currentWorkspaceId === submittedWorkspace)}
              onOverviewFailure={resetOverviewSubmission}
              onOverviewStopped={resetOverviewSubmission}
              onAskAI={handleAskAI}
              onClose={handleClose}
            />
          </Suspense>
        )}
        </SearchPreviewContext.Provider>
      </Dialog>
    </>
  );
}

export default Search;
