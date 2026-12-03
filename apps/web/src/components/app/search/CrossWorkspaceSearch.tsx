import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { ViewService } from '@/application/services/domains';
import { notify } from '@/components/_shared/notify';
import { Button } from '@/components/ui/button';

import ViewList, { type SearchViewListItem } from './ViewList';
import { fetchWorkspaceSearchPage, mergeWorkspaceSearchRows, workspaceSearchHref, type WorkspaceSearchScope, type WorkspaceSearchPage } from './cross-workspace-search';

type WorkspaceState = WorkspaceSearchPage & { retryOffset?: number };
type Request = { scope: WorkspaceSearchScope; offset: number };
const concurrency = 3;

export default function CrossWorkspaceSearch({ query, workspaces, onClose }: {
  query: string;
  workspaces: WorkspaceSearchScope[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [pages, setPages] = useState<Map<string, WorkspaceState>>(() => new Map());
  const [loading, setLoading] = useState(Boolean(query));
  const [opening, setOpening] = useState(false);
  const openingRef = useRef(false);
  const runningRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const [streamId] = useState(() => 'workspace-search:' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now() + ':' + Math.random()));
  const names = useMemo(() => new Map(workspaces.map(scope => [scope.id, scope.name])), [workspaces]);
  const allowed = useMemo(() => new Set(names.keys()), [names]);

  const run = useCallback(async (requests: Request[], controller: AbortController) => {
    if (!query || runningRef.current || controller.signal.aborted || requests.length === 0) return;
    runningRef.current = true;
    setLoading(true);
    const current = () => controllerRef.current === controller && !controller.signal.aborted;
    try {
      for (let i = 0; i < requests.length && current(); i += concurrency) {
        await Promise.all(requests.slice(i, i + concurrency).map(async ({ scope, offset }) => {
          try {
            const result = await fetchWorkspaceSearchPage(scope, query, offset, allowed, names, controller.signal, streamId + ':' + scope.id);
            if (!current()) return;
            setPages(previous => {
              const next = new Map(previous);
              const old = previous.get(scope.id);
              next.set(scope.id, { ...result, rows: mergeWorkspaceSearchRows(old?.rows ?? [], result.rows),
                ...(result.incomplete ? { retryOffset: offset } : {}) });
              return next;
            });
          } catch {
            if (!current()) return;
            setPages(previous => {
              const next = new Map(previous);
              next.set(scope.id, { ...(previous.get(scope.id) ?? { rows: [], nextOffset: null, legacy: false, incomplete: false }), retryOffset: offset });
              return next;
            });
          }
        }));
      }
    } finally {
      if (current()) {
        runningRef.current = false;
        setLoading(false);
      }
    }
  }, [query, names, allowed, streamId]);

  useLayoutEffect(() => {
    const controller = new AbortController();
    controllerRef.current = controller;
    setPages(new Map());
    setLoading(Boolean(query));
    openingRef.current = false;
    setOpening(false);
    const timer = query ? window.setTimeout(() => void run(workspaces.map(scope => ({ scope, offset: 0 })), controller), 300) : undefined;
    return () => {
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        runningRef.current = false;
      }
    };
  }, [query, run, workspaces]);

  const rows = useMemo(() => mergeWorkspaceSearchRows([], workspaces.flatMap(scope => pages.get(scope.id)?.rows ?? []))
    .filter(row => allowed.has(row.workspaceId)), [pages, workspaces, allowed]);
  const byId = useMemo(() => new Map(rows.map(row => [row.id, row])), [rows]);
  const retry = workspaces.flatMap(scope => {
    const offset = pages.get(scope.id)?.retryOffset;
    return offset === undefined ? [] : [{ scope, offset }];
  });
  const more = workspaces.flatMap(scope => {
    const state = pages.get(scope.id);
    return state?.nextOffset != null && state.retryOffset === undefined ? [{ scope, offset: state.nextOffset }] : [];
  });

  const open = async (item: SearchViewListItem) => {
    const row = byId.get(item.id);
    const controller = controllerRef.current;
    if (!row || !allowed.has(row.workspaceId) || !controller || controller.signal.aborted || openingRef.current) return;
    openingRef.current = true;
    setOpening(true);
    try {
      const fresh = await ViewService.refresh(row.workspaceId, row.view.view_id);
      if (controllerRef.current !== controller || controller.signal.aborted) return;
      const href = fresh && workspaceSearchHref(row, fresh);
      if (!href) {
        notify.error(t('pageTabs.unavailable'));
        return;
      }
      navigate(href);
      onClose();
    } catch {
      if (controllerRef.current === controller && !controller.signal.aborted) notify.error(t('pageTabs.openFailed'));
    } finally {
      if (controllerRef.current === controller && !controller.signal.aborted) {
        openingRef.current = false;
        setOpening(false);
      }
    }
  };

  if (!query) return <p className='p-4 text-sm text-text-secondary'>{t('navigationSearch.crossWorkspacePrompt')}</p>;
  return <ViewList title={t('navigationSearch.allWorkspaces')} items={rows} query={query}
    loading={loading && rows.length === 0} loadingMore={loading} hasMore={more.length > 0}
    onLoadMore={() => controllerRef.current && void run(more, controllerRef.current)}
    onSelectResult={item => { if (!opening) void open(item); }} onClose={onClose}
    header={<div className='flex flex-col gap-2 px-4 pt-3 text-xs text-text-secondary'>
      <p>{t('navigationSearch.crossWorkspaceHint')}</p>
      {retry.length > 0 && <div role='status' className='flex flex-wrap items-center gap-2'>
        <span>{t('navigationSearch.crossWorkspacePartial')}: {retry.map(item => item.scope.name).join('، ')}</span>
        <Button type='button' size='sm' variant='outline' disabled={loading} onClick={() => controllerRef.current && void run(retry, controllerRef.current)}>{t('navigationSearch.retry')}</Button>
      </div>}
      {[...pages.values()].some(state => state.legacy) && <p>{t('navigationSearch.crossWorkspaceLegacy')}</p>}
    </div>} />;
}
