import { Database, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';

import {
  databaseCatalogViewToView,
  getCachedWorkspaceDatabaseCatalog,
  getWorkspaceDatabaseCatalog,
  getWorkspaceDatabaseCatalogPreview,
  getWorkspaceDatabaseCatalogRevision,
  refreshWorkspaceDatabaseCatalog,
  subscribeWorkspaceDatabaseCatalog,
} from '@/application/services/js-services/workspace-database-catalog';
import { getCachedWorkspaceViewMetadata } from '@/application/services/js-services/workspace-view-metadata';
import { getTokenParsed } from '@/application/session/token';
import { useAppFavorites, useAppRecent, useCurrentWorkspaceId, useToView } from '@/components/app/app.hooks';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

import { DatabaseDetails } from './DatabaseDetails';
import { libraryDatabaseEntries } from './databaseLibrary';
import { isLibraryViewMetadata, loadLibraryViewMetadata } from './library-view-metadata';
import { LibraryCatalog, type LibraryItem } from './LibraryCatalog';
import { LibraryTableActions, libraryRoute, openNativeLibrary } from './LibraryTableActions';

type Tab = 'all' | 'recent' | 'favorites';
type PageLabel = Tab | 'title' | 'intro' | 'refresh' | 'partialError' | 'loadError' |
  'nativeTable' | 'nativeHelp' | 'nativeContinue' | 'nativeError';

export function LibraryPage() {
  const { t: translate, i18n } = useTranslation();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const catalogOnly = search.get('catalog') === '1';
  const t = translate as unknown as (key: `databaseLibrary.${PageLabel}` | 'loading' | 'button.cancel') => string;
  const workspaceId = useCurrentWorkspaceId();
  const toView = useToView();
  const { favoriteViews, loadFavoriteViews } = useAppFavorites();
  const { recentViews, loadRecentViews } = useAppRecent();
  const userId = getTokenParsed()?.user.id;
  const scope = JSON.stringify([userId, workspaceId]);
  const scopeRef = useRef(scope);

  scopeRef.current = scope;
  const getRevision = useCallback(() => workspaceId ? getWorkspaceDatabaseCatalogRevision(workspaceId) : '', [workspaceId]);
  const catalogRevision = useSyncExternalStore(subscribeWorkspaceDatabaseCatalog, getRevision, () => '');
  const catalog = workspaceId && userId ? getWorkspaceDatabaseCatalogPreview(workspaceId) : undefined;
  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const [loadState, setLoadState] = useState<{ scope: string; loading: boolean; failed: boolean }>();
  const [metadataError, setMetadataError] = useState('');
  const [refreshError, setRefreshError] = useState('');
  const [refreshingScope, setRefreshingScope] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [metadataRevision, setMetadataRevision] = useState(0);
  const appliedRefresh = useRef(0);
  const [setupOpen, setSetupOpen] = useState(false);
  const [nativeBusy, setNativeBusy] = useState(false);
  const [nativeError, setNativeError] = useState('');
  const locale = i18n.resolvedLanguage?.startsWith('fa') || i18n.language?.startsWith('fa') ? 'fa' : 'en';

  useEffect(() => {
    if (!workspaceId || !userId || catalogOnly) return;
    const controller = new AbortController();

    void openNativeLibrary(workspaceId, false, locale, controller.signal, false).then((id) => {
      if (!controller.signal.aborted && id) navigate(libraryRoute(workspaceId, id), { replace: true });
    }).catch(() => {
      if (!controller.signal.aborted) setNativeError(scope);
    });
    return () => controller.abort();
  }, [workspaceId, userId, catalogOnly, locale, navigate, scope]);

  const createNative = async () => {
    if (!workspaceId || nativeBusy) return;
    setNativeBusy(true);
    setNativeError('');
    try {
      const id = await openNativeLibrary(workspaceId, true, locale, undefined, false);

      if (scopeRef.current !== scope || getTokenParsed()?.user.id !== userId) return;
      if (!id) throw new Error('Library unavailable');
      navigate(libraryRoute(workspaceId, id), { replace: true });
    } catch {
      if (scopeRef.current === scope) setNativeError(scope);
    } finally {
      if (scopeRef.current === scope) { setNativeBusy(false); setSetupOpen(false); }
    }
  };

  const refresh = useCallback(() => {
    if (!workspaceId || !userId) return;
    setRefreshingScope(scope);
    setRefreshError('');
    void refreshWorkspaceDatabaseCatalog(workspaceId).then(() => {
      if (scopeRef.current === scope && getTokenParsed()?.user.id === userId) setRefreshVersion((n) => n + 1);
    }).catch(() => {
      if (scopeRef.current === scope) setRefreshError(scope);
    }).finally(() => {
      if (scopeRef.current === scope) setRefreshingScope('');
    });
  }, [scope, userId, workspaceId]);

  useEffect(() => {
    if (!workspaceId || !userId || getCachedWorkspaceDatabaseCatalog(workspaceId)) return;
    let active = true;

    setLoadState({ scope, loading: true, failed: false });
    void getWorkspaceDatabaseCatalog(workspaceId).then(() => {
      if (active) setLoadState({ scope, loading: false, failed: false });
    }).catch(() => {
      if (active) setLoadState({ scope, loading: false, failed: true });
    });
    return () => { active = false; };
  }, [workspaceId, userId, scope, catalogRevision]);

  useEffect(() => {
    if (!workspaceId || !userId) return;
    void Promise.allSettled([loadFavoriteViews?.(), loadRecentViews?.()]);
  }, [workspaceId, userId, loadFavoriteViews, loadRecentViews]);

  useEffect(() => {
    if (!workspaceId || !userId || !catalog || !getCachedWorkspaceDatabaseCatalog(workspaceId) || refreshingScope === scope) return;
    let active = true;
    const force = appliedRefresh.current !== refreshVersion;

    appliedRefresh.current = refreshVersion;
    setMetadataError('');
    void loadLibraryViewMetadata(workspaceId, libraryDatabaseEntries(catalog), force,
      () => active && scopeRef.current === scope && getTokenParsed()?.user.id === userId,
      () => { if (active) setMetadataRevision((n) => n + 1); }
    ).then((failed) => {
      if (active && failed) setMetadataError(scope);
    });
    return () => { active = false; };
  }, [workspaceId, userId, scope, catalog, refreshingScope, refreshVersion]);

  const items = useMemo<LibraryItem[]>(() => {
    if (!catalog || !workspaceId) return [];
    const views = new Map(catalog.flatMap((database) => database.views.map((view) =>
      [view.view_id, { databaseId: database.database_id, view }] as const
    )));

    return libraryDatabaseEntries(catalog).flatMap((entry) => {
      const summary = views.get(entry.viewId);

      if (!summary) return [];
      const cached = getCachedWorkspaceViewMetadata(workspaceId, entry.viewId);
      const view = isLibraryViewMetadata(cached, entry, workspaceId)
        ? { ...cached, name: summary.view.name, icon: summary.view.icon }
        : databaseCatalogViewToView(summary.databaseId, summary.view);

      return [{ ...entry, view }];
    });
  // The shared metadata cache is updated in batches outside React.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, workspaceId, metadataRevision]);
  const loading = Boolean(workspaceId && userId && !catalog && (loadState?.scope !== scope || loadState.loading));
  const error = refreshError === scope || (workspaceId && !getCachedWorkspaceDatabaseCatalog(workspaceId) &&
    loadState?.scope === scope && loadState.failed)
    ? t('databaseLibrary.loadError') : metadataError === scope ? t('databaseLibrary.partialError') : '';

  const selected = useMemo(() => {
    if (tab === 'all') return items;
    const views = tab === 'favorites' ? favoriteViews : recentViews;
    const order = new Map((views ?? []).map((view, index) => [view.view_id, index]));
    const matching = items.filter((item) => item.viewIds.some((id) => order.has(id)));

    if (tab === 'recent') {
      const rank = (item: LibraryItem) => Math.min(...item.viewIds.map((id) => order.get(id) ?? Infinity));

      matching.sort((a, b) => rank(a) - rank(b));
    }

    return matching;
  }, [items, tab, favoriteViews, recentViews]);

  return <section className='mx-auto w-full max-w-[1320px] px-8 py-10 max-sm:px-4 max-sm:py-6' aria-label={t('databaseLibrary.title')}>
    <div className='flex flex-wrap items-start justify-between gap-4'>
      <div className='flex min-w-0 items-start gap-3'>
        <div className='flex size-10 shrink-0 items-center justify-center rounded-400 border border-border-primary bg-fill-content text-icon-primary'>
          <Database aria-hidden className='size-5' />
        </div>
        <div className='min-w-0'>
          <h1 className='text-3xl font-semibold text-text-primary'>{t('databaseLibrary.title')}</h1>
          <p className='mt-1 text-sm text-text-secondary'>{t('databaseLibrary.intro')}</p>
        </div>
      </div>
      <div className='flex flex-wrap items-center gap-2'>
        <Button type='button' variant='outline' onClick={refresh} disabled={loading || refreshingScope === scope}>
          <RefreshCw aria-hidden className='size-4' />{t('databaseLibrary.refresh')}
        </Button>
        <Button type='button' variant='outline' disabled={nativeBusy || !workspaceId} onClick={() => setSetupOpen(true)}>
          {t('databaseLibrary.nativeTable')}
        </Button>
        <LibraryTableActions onCreated={refresh} />
      </div>
    </div>

    {nativeError === scope && <p role='alert' className='mt-3 text-sm text-text-error'>{t('databaseLibrary.nativeError')}</p>}
    <Dialog open={setupOpen} onOpenChange={(value) => { if (!nativeBusy) setSetupOpen(value); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('databaseLibrary.nativeTable')}</DialogTitle>
          <DialogDescription>{t('databaseLibrary.nativeHelp')}</DialogDescription>
        </DialogHeader>
        <div className='flex justify-end gap-2'>
          <Button type='button' variant='ghost' disabled={nativeBusy} onClick={() => setSetupOpen(false)}>{t('button.cancel')}</Button>
          <Button type='button' loading={nativeBusy} onClick={() => void createNative()}>{t('databaseLibrary.nativeContinue')}</Button>
        </div>
      </DialogContent>
    </Dialog>

    <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)} className='mt-8 gap-5'>
      <TabsList aria-label={t('databaseLibrary.title')} className='w-full justify-start border-b border-border-primary'>
        {(['all', 'recent', 'favorites'] as const).map((value) =>
          <TabsTrigger key={value} value={value} className='px-3'>{t(`databaseLibrary.${value}`)}</TabsTrigger>)}
      </TabsList>
      <TabsContent value={tab}>
        {error && <p role='alert' className='mb-4 text-sm text-text-error'>{error}</p>}
        {loading ? <p role='status' className='py-6 text-sm text-text-secondary'>{t('loading')}</p> :
          <LibraryCatalog items={selected} query={query} onQueryChange={setQuery}
            onOpen={(id) => { void toView(id); }}
            renderDetails={(item) => <DatabaseDetails databaseId={item.databaseId} viewId={item.viewId} onSaved={refresh} />} />}
      </TabsContent>
    </Tabs>
  </section>;
}
