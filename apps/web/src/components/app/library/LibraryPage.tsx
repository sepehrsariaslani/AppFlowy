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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

import { DatabaseDetails } from './DatabaseDetails';
import { libraryDatabaseEntries } from './databaseLibrary';
import { isLibraryViewMetadata, loadLibraryViewMetadata } from './library-view-metadata';
import { LibraryCatalog, type LibraryItem } from './LibraryCatalog';
import { LibraryTableActions } from './LibraryTableActions';
import {
  getNativeLibraryDatabaseDetails,
  libraryRoute,
  loadNativeLibraryCatalogDetails,
  openNativeLibrary,
  updateNativeLibraryProperty,
  type NativeLibraryDatabaseDetails,
  type NativeLibraryProperty,
} from './native-database-library';

type Tab = 'all' | 'recent' | 'favorites';
type PageLabel = Tab | 'title' | 'intro' | 'refresh' | 'partialError' | 'loadError' |
  'nativeTable' | 'nativeHelp' | 'nativeContinue' | 'nativeError';
const emptyNativeDetails = new Map<string, NativeLibraryDatabaseDetails>();

export function LibraryPage() {
  const { t, i18n } = useTranslation();
  const workspaceId = useCurrentWorkspaceId();
  const userId = getTokenParsed()?.user.id;
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const catalogOnly = search.get('catalog') === '1';
  const locale = i18n.resolvedLanguage?.startsWith('fa') || i18n.language?.startsWith('fa') ? 'fa' : 'en';
  const scope = JSON.stringify([workspaceId, userId, locale]);
  const scopeRef = useRef(scope);
  const [attempt, setAttempt] = useState(0);
  const [failedScope, setFailedScope] = useState('');

  scopeRef.current = scope;
  useEffect(() => {
    if (!workspaceId || !userId || catalogOnly) return;
    const controller = new AbortController();

    // Open the existing private table or provision it once, then index in the native view.
    void openNativeLibrary(workspaceId, true, locale, controller.signal, false).then((id) => {
      if (controller.signal.aborted || scopeRef.current !== scope || getTokenParsed()?.user.id !== userId) return;
      if (!id) throw new Error('Library unavailable');
      navigate(libraryRoute(workspaceId, id), { replace: true });
    }).catch(() => {
      if (!controller.signal.aborted && scopeRef.current === scope) setFailedScope(scope);
    });
    return () => controller.abort();
  }, [workspaceId, userId, catalogOnly, locale, scope, attempt, navigate]);

  if (catalogOnly) return <LibraryCatalogPage />;
  return <section className='mx-auto w-full max-w-[1320px] px-8 py-10 max-sm:px-4' aria-label={t('databaseLibrary.title')}>
    {failedScope === scope ? <div className='flex flex-col items-start gap-3'>
      <p role='alert' className='text-sm text-text-error'>{t('databaseLibrary.nativeError')}</p>
      <div className='flex flex-wrap gap-2'>
        <Button type='button' variant='outline' onClick={() => { setFailedScope(''); setAttempt((n) => n + 1); }}>
          {t('databaseLibrary.reload')}
        </Button>
        <Button type='button' variant='ghost' onClick={() => navigate(`/app/${workspaceId}?library=1&catalog=1`)}>
          {t('databaseLibrary.all')}
        </Button>
      </div>
    </div> : <p role='status' className='text-sm text-text-secondary'>{t('loading')}</p>}
  </section>;
}

function LibraryCatalogPage() {
  const { t: translate } = useTranslation();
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
  const entries = useMemo(() => catalog ? libraryDatabaseEntries(catalog) : [], [catalog]);
  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const [loadState, setLoadState] = useState<{ scope: string; loading: boolean; failed: boolean }>();
  const [metadataError, setMetadataError] = useState('');
  const [nativeDetailsState, setNativeDetailsState] = useState<{
    scope: string; details: Map<string, NativeLibraryDatabaseDetails>; loading: boolean; failed: boolean;
  }>();
  const [refreshError, setRefreshError] = useState('');
  const [refreshingScope, setRefreshingScope] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [metadataRevision, setMetadataRevision] = useState(0);
  const appliedRefresh = useRef(0);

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
    void loadLibraryViewMetadata(workspaceId, entries, force,
      () => active && scopeRef.current === scope && getTokenParsed()?.user.id === userId,
      () => { if (active) setMetadataRevision((n) => n + 1); }
    ).then((failed) => {
      if (active && failed) setMetadataError(scope);
    });
    return () => { active = false; };
  }, [workspaceId, userId, scope, catalog, entries, refreshingScope, refreshVersion]);

  useEffect(() => {
    if (!workspaceId || !userId || !catalog || !getCachedWorkspaceDatabaseCatalog(workspaceId) || refreshingScope === scope) return;
    const controller = new AbortController();

    setNativeDetailsState({ scope, details: new Map(), loading: true, failed: false });
    void loadNativeLibraryCatalogDetails(workspaceId, entries.map((entry) => entry.databaseId), controller.signal,
      (databaseId, details) => {
        if (scopeRef.current !== scope || getTokenParsed()?.user.id !== userId) return;
        setNativeDetailsState((current) => ({
          scope,
          loading: current?.scope === scope ? current.loading : true,
          failed: current?.scope === scope ? current.failed : false,
          details: new Map(current?.scope === scope ? current.details : []).set(databaseId, details),
        }));
      }
    ).then((failed) => {
      if (controller.signal.aborted || scopeRef.current !== scope || getTokenParsed()?.user.id !== userId) return;
      setNativeDetailsState((current) => current?.scope === scope ? { ...current, loading: false, failed } : current);
    });
    return () => controller.abort();
  }, [workspaceId, userId, scope, catalog, entries, refreshingScope, refreshVersion]);

  const items = useMemo<LibraryItem[]>(() => {
    if (!catalog || !workspaceId) return [];
    const views = new Map(catalog.flatMap((database) => database.views.map((view) =>
      [view.view_id, { databaseId: database.database_id, view }] as const
    )));

    return entries.flatMap((entry) => {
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
  }, [catalog, entries, workspaceId, metadataRevision]);
  const loading = Boolean(workspaceId && userId && !catalog && (loadState?.scope !== scope || loadState.loading));
  const nativeDetails = nativeDetailsState?.scope === scope ? nativeDetailsState.details : emptyNativeDetails;
  const nativeDetailsFailed = nativeDetailsState?.scope === scope && nativeDetailsState.failed;
  const error = refreshError === scope || (workspaceId && !getCachedWorkspaceDatabaseCatalog(workspaceId) &&
    loadState?.scope === scope && loadState.failed)
    ? t('databaseLibrary.loadError') : metadataError === scope || nativeDetailsFailed ? t('databaseLibrary.partialError') : '';

  const saveNativeProperty = useCallback(async (databaseId: string, property: NativeLibraryProperty,
    value: string | number | boolean, rowRevision: string) => {
    if (!workspaceId || !userId) throw new Error('Session unavailable');
    const ownerScope = scope;

    try {
      const result = await updateNativeLibraryProperty(workspaceId, databaseId, property.id, value, rowRevision);

      if (scopeRef.current !== ownerScope || getTokenParsed()?.user.id !== userId) throw new Error('Session changed');
      if (result.rowRevision) {
        setNativeDetailsState((current) => {
          if (current?.scope !== ownerScope || !current.details.has(databaseId)) return current;
          const details = current.details.get(databaseId)!;

          return { ...current, details: new Map(current.details).set(databaseId, {
            ...details,
            rowRevision: result.rowRevision,
            properties: details.properties.map((item) => item.id === property.id ? { ...item, value } : item),
          }) };
        });
        return;
      }

      const updated = await getNativeLibraryDatabaseDetails(workspaceId, databaseId);

      if (scopeRef.current !== ownerScope || getTokenParsed()?.user.id !== userId) throw new Error('Session changed');
      setNativeDetailsState((current) => current?.scope === ownerScope && current.details.has(databaseId) ? {
        ...current, details: new Map(current.details).set(databaseId, updated),
      } : current);
    } catch (error) {
      if (scopeRef.current === ownerScope && getTokenParsed()?.user.id === userId) {
        const latest = await getNativeLibraryDatabaseDetails(workspaceId, databaseId).catch(() => undefined);

        if (latest) setNativeDetailsState((current) => current?.scope === ownerScope ? {
          ...current, details: new Map(current.details).set(databaseId, latest),
        } : current);
      }

      throw error;
    }
  }, [workspaceId, userId, scope]);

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
        <LibraryTableActions onCreated={refresh} />
      </div>
    </div>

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
            nativeDetailsByDatabaseId={nativeDetails} onPropertyUpdate={saveNativeProperty}
            renderDetails={(item) => <DatabaseDetails databaseId={item.databaseId} viewId={item.viewId} onSaved={refresh} />} />}
      </TabsContent>
    </Tabs>
  </section>;
}
