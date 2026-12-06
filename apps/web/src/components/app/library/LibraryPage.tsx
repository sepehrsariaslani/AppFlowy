import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ViewService } from '@/application/services/domains';
import { getView } from '@/application/services/js-services/http/view-api';
import { getTokenParsed } from '@/application/session/token';
import type { View } from '@/application/types';
import PageIcon from '@/components/_shared/view-icon/PageIcon';
import { useAppFavorites, useAppRecent, useCurrentWorkspaceId, useToView } from '@/components/app/app.hooks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { normalizeTitleSearch } from '@/components/app/search/title-search';

import { DatabaseDetails } from './DatabaseDetails';
import { libraryDatabaseEntries, readLibraryDetails, type LibraryDatabase } from './databaseLibrary';

type Item = LibraryDatabase & { view: View };
type Tab = 'all' | 'recent' | 'favorites';

export function LibraryPage() {
  const { t, i18n } = useTranslation();
  const workspaceId = useCurrentWorkspaceId();
  const toView = useToView();
  const { favoriteViews, loadFavoriteViews } = useAppFavorites();
  const { recentViews, loadRecentViews } = useAppRecent();
  const [items, setItems] = useState<Item[]>([]);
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
    setItems([]); setError(''); setLoading(Boolean(workspaceId));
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
      } finally { if (request === generation.current) setLoading(false); }
    })();
    return () => { generation.current += 1; };
  }, [workspaceId, revision, loadFavoriteViews, loadRecentViews, t]);

  const filtered = useMemo(() => {
    const needle = normalizeTitleSearch(query);
    const favoriteIds = new Set((favoriteViews ?? []).map((view) => view.view_id));
    const recentIds = new Map((recentViews ?? []).map((view, index) => [view.view_id, index]));
    const result = items.filter((item) => {
      if (tab === 'favorites' && !item.viewIds.some((id) => favoriteIds.has(id))) return false;
      if (tab === 'recent' && !item.viewIds.some((id) => recentIds.has(id))) return false;
      const details = readLibraryDetails(item.view);
      return !needle || [item.view.name, details?.owner, details?.status, details?.description, ...(details?.properties.flatMap((p) => [p.name, p.value]) ?? [])]
        .some((value) => value && normalizeTitleSearch(value).includes(needle));
    });
    if (tab === 'recent') result.sort((a, b) => Math.min(...a.viewIds.map((id) => recentIds.get(id) ?? Infinity)) - Math.min(...b.viewIds.map((id) => recentIds.get(id) ?? Infinity)));
    return result;
  }, [items, query, tab, favoriteViews, recentViews]);

  return <section className='mx-auto w-full max-w-[1200px] px-8 py-10 max-sm:px-4' aria-label={t('databaseLibrary.title')}>
    <div className='flex flex-wrap items-center justify-between gap-4'>
      <div><h1 className='text-3xl font-semibold text-text-primary'>{t('databaseLibrary.title')}</h1><p className='mt-2 text-sm text-text-secondary'>{t('databaseLibrary.intro')}</p></div>
      <Button variant='outline' onClick={refresh}>{t('databaseLibrary.refresh')}</Button>
    </div>
    <div className='mt-7 flex flex-wrap items-center gap-2' role='tablist' aria-label={t('databaseLibrary.title')}>
      {(['all', 'recent', 'favorites'] as const).map((value) => <Button key={value} role='tab' aria-selected={tab === value} variant={tab === value ? 'outline' : 'ghost'} size='sm' onClick={() => setTab(value)}>{t(`databaseLibrary.${value}`)}</Button>)}
      <Input aria-label={t('databaseLibrary.search')} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('databaseLibrary.search')} className='ms-auto w-full max-w-[260px] max-sm:max-w-none' />
    </div>
    {error && <p role='alert' className='mt-4 text-sm text-text-error'>{error}</p>}
    {loading ? <p role='status' className='mt-8 text-text-secondary'>{t('loading')}</p> : filtered.length === 0 ? <p className='mt-8 text-text-secondary'>{t('databaseLibrary.empty')}</p> :
      <div className='mt-5 overflow-x-auto'><table className='w-full min-w-[700px] text-start text-sm'>
        <thead className='border-b border-border-primary text-text-secondary'><tr>{(['name', 'owner', 'status', 'description', 'lastEdited'] as const).map((key) => <th key={key} scope='col' className='px-3 py-3 text-start font-medium'>{t(`databaseLibrary.${key}`)}</th>)}<th scope='col'><span className='sr-only'>{t('databaseLibrary.details')}</span></th></tr></thead>
        <tbody>{filtered.map((item) => {
          const details = readLibraryDetails(item.view);
          const edited = item.view.last_edited_time ? new Date(item.view.last_edited_time) : null;
          return <tr key={item.databaseId} className='border-b border-border-primary hover:bg-fill-content-hover'>
            <td className='px-3 py-2'><button type='button' className='flex max-w-[300px] items-center gap-2 text-start font-medium hover:underline' onClick={() => void toView(item.viewId)}><PageIcon view={item.view} className='flex h-5 w-5 shrink-0 items-center justify-center' /><span className='truncate'>{item.view.name || t('menuAppHeader.defaultNewPageName')}</span></button></td>
            <td className='px-3 py-2'>{details?.owner || '—'}</td><td className='px-3 py-2'>{details?.status || '—'}</td><td className='max-w-[230px] truncate px-3 py-2'>{details?.description || '—'}</td>
            <td className='whitespace-nowrap px-3 py-2'>{edited && !Number.isNaN(edited.getTime()) ? new Intl.DateTimeFormat(i18n.resolvedLanguage || i18n.language, { dateStyle: 'medium' }).format(edited) : '—'}</td>
            <td className='px-3 py-2'><DatabaseDetails databaseId={item.databaseId} viewId={item.viewId} onSaved={refresh} /></td>
          </tr>;
        })}</tbody>
      </table></div>}
  </section>;
}
