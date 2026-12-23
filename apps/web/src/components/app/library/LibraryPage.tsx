import { Database, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ViewService } from '@/application/services/domains';
import { getView } from '@/application/services/js-services/http/view-api';
import { getTokenParsed } from '@/application/session/token';
import { useAppFavorites, useAppRecent, useCurrentWorkspaceId, useToView } from '@/components/app/app.hooks';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

import { DatabaseDetails } from './DatabaseDetails';
import { LibraryCatalog, type LibraryItem } from './LibraryCatalog';
import { libraryDatabaseEntries } from './databaseLibrary';

type Tab = 'all' | 'recent' | 'favorites';
type PageLabel = Tab | 'title' | 'intro' | 'refresh' | 'partialError' | 'loadError';

export function LibraryPage() {
  const { t: translate } = useTranslation();
  const t = translate as unknown as (key: `databaseLibrary.${PageLabel}` | 'loading') => string;
  const workspaceId = useCurrentWorkspaceId();
  const toView = useToView();
  const { favoriteViews, loadFavoriteViews } = useAppFavorites();
  const { recentViews, loadRecentViews } = useAppRecent();
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const generation = useRef(0);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);

  useEffect(() => {
    const request = ++generation.current;
    const userId = getTokenParsed()?.user.id;
    setItems([]);
    setError('');
    setLoading(Boolean(workspaceId && userId));
    if (!workspaceId || !userId) return;

    void Promise.allSettled([loadFavoriteViews?.(), loadRecentViews?.()]);
    void (async () => {
      try {
        const databases = await ViewService.refreshWorkspaceDatabaseCatalog(workspaceId);
        const entries = libraryDatabaseEntries(databases);
        const results = await Promise.allSettled(entries.map(async (entry) => {
          const view = await getView(workspaceId, entry.viewId, 0);
          if (view.view_id !== entry.viewId || view.deleted_at) throw new Error('View unavailable');
          return { ...entry, view };
        }));
        if (request !== generation.current || getTokenParsed()?.user.id !== userId) return;
        setItems(results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []));
        if (results.some((result) => result.status === 'rejected')) setError(t('databaseLibrary.partialError'));
      } catch {
        if (request === generation.current) setError(t('databaseLibrary.loadError'));
      } finally {
        if (request === generation.current) setLoading(false);
      }
    })();
    return () => { generation.current += 1; };
  }, [workspaceId, revision, loadFavoriteViews, loadRecentViews, t]);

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
      <Button type='button' variant='outline' onClick={refresh} disabled={loading}>
        <RefreshCw aria-hidden className='size-4' />{t('databaseLibrary.refresh')}
      </Button>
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
            renderDetails={(item) => <DatabaseDetails databaseId={item.databaseId} viewId={item.viewId} onSaved={refresh} />} />}
      </TabsContent>
    </Tabs>
  </section>;
}
