import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { TimelineDependencyType, timelineLinkKey, type TimelineDependencyLink } from '@/application/database-yjs/database.type';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { copyTextToClipboard } from '@/utils/copy';
import { normalizeDashboardText } from '@/utils/normalize-text';

import { linkOf, type DependencyGraph } from './scale/dependencies';

const PAGE_SIZE = 20;
const DEPENDENCY_TYPES = [
  [TimelineDependencyType.FinishToStart, 'timeline.link.finishToStart'],
  [TimelineDependencyType.StartToStart, 'timeline.link.startToStart'],
  [TimelineDependencyType.FinishToFinish, 'timeline.link.finishToFinish'],
  [TimelineDependencyType.StartToFinish, 'timeline.link.startToFinish'],
] as const;
const typeLabels = new Map<TimelineDependencyType, (typeof DEPENDENCY_TYPES)[number][1]>(DEPENDENCY_TYPES);

type DependencyRow = { rowId: string; title: string; start?: Date | null };
type Entry = {
  from: string; to: string; fromTitle: string; toTitle: string;
  source: 'web' | 'native'; key: string; link: TimelineDependencyLink;
};

export function visibleTimelineDependencies(
  rows: readonly DependencyRow[],
  visible: ReadonlySet<string>,
  web: DependencyGraph,
  native: DependencyGraph
): Entry[] {
  const titles = new Map<string, string>();

  rows.forEach(({ rowId, title, start }) => {
    if (visible.has(rowId) && start && Number.isFinite(start.getTime())) titles.set(rowId, title);
  });
  const result = new Map<string, Entry>();

  for (const [source, graph] of ([['web', web], ['native', native]] as const)) {
    graph.predecessors.forEach((before, to) => {
      const toTitle = titles.get(to);

      if (toTitle === undefined) return;
      for (const from of before) {
        const fromTitle = titles.get(from);
        const key = timelineLinkKey(from, to);

        if (from !== to && fromTitle !== undefined && !result.has(key)) {
          result.set(key, { from, to, fromTitle, toTitle, source, key, link: linkOf(graph, from, to) });
        }
      }
    });
  }

  return Array.from(result.values());
}

function searchText(text: string): string {
  return normalizeDashboardText(text).replace(/ك/g, 'ک').replace(/[يى]/g, 'ی').replace(/[\u200c\u200d\s]+/g, ' ').trim();
}

const sources = ['all', 'web', 'native'] as const;
type SourceFilter = (typeof sources)[number];
const offsetModes = ['all', 'earlier', 'later', 'same'] as const;
type OffsetMode = (typeof offsetModes)[number];
const searchScopes = ['either', 'predecessor', 'successor'] as const;
type SearchScope = (typeof searchScopes)[number];
const sortModes = ['view', 'conflict', 'lagAsc', 'lagDesc', 'predecessor', 'successor'] as const;
type SortMode = (typeof sortModes)[number];

type Props = {
  entries: readonly Entry[];
  conflictKeys: ReadonlySet<string>;
  disabled?: boolean;
  onOpenTask?: (id: string) => void;
};

export function TimelineDependencyList({ entries, conflictKeys, disabled, onOpenTask }: Props) {
  const { t, i18n } = useTranslation();
  const searchId = useId();
  const searchScopeId = useId();
  const conflictsId = useId();
  const typeId = useId();
  const offsetId = useId();
  const sourceId = useId();
  const sortId = useId();
  const resultsId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('either');
  const [onlyConflicts, setOnlyConflicts] = useState(false);
  const [relationType, setRelationType] = useState<TimelineDependencyType>();
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [offsetMode, setOffsetMode] = useState<OffsetMode>('all');
  const [sortMode, setSortMode] = useState<SortMode>('view');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const navigating = useRef(false);
  const copyInFlight = useRef(false);
  const [copying, setCopying] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const resultsList = useRef<HTMLUListElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const collapseTrigger = useRef<HTMLButtonElement | null>(null);
  const nextFocus = useRef<{ index: number; key: string } | null>(null);
  const untitled = t('nativeTaskDependencies.untitled');
  const conflicts = useMemo(() => entries.filter(({ key }) => conflictKeys.has(key)), [entries, conflictKeys]);
  const showSourceFilter = sourceFilter !== 'all' ||
    (entries.some(({ source }) => source === 'native') && entries.some(({ source }) => source === 'web'));
  const results = useMemo(() => {
    const eligible = onlyConflicts ? conflicts : entries;
    const source = eligible.filter(({ link, source }) => {
      if (sourceFilter !== 'all' && source !== sourceFilter) return false;
      if (relationType !== undefined && link.type !== relationType) return false;
      if (offsetMode === 'all') return true;
      if (!Number.isFinite(link.lag)) return false;
      return offsetMode === 'earlier' ? link.lag < 0 : offsetMode === 'later' ? link.lag > 0 : link.lag === 0;
    });
    const terms = searchText(query).split(' ').filter(Boolean);

    if (terms.length === 0) return source;
    return source.filter(({ fromTitle, toTitle }) => {
      const from = fromTitle.trim() || untitled;
      const to = toTitle.trim() || untitled;
      const label = searchText(searchScope === 'predecessor' ? from : searchScope === 'successor' ? to : `${from} ${to}`);

      return terms.every((term) => label.includes(term));
    });
  }, [conflicts, entries, offsetMode, onlyConflicts, query, relationType, searchScope, sourceFilter, untitled]);
  const sortedResults = useMemo(() => {
    if (sortMode === 'view') return results;
    if (sortMode === 'predecessor' || sortMode === 'successor') {
      const field = sortMode === 'predecessor' ? 'fromTitle' : 'toTitle';
      const compare = new Intl.Collator(i18n?.resolvedLanguage ?? i18n?.language, {
        numeric: true, sensitivity: 'base',
      }).compare;
      return results.map((entry) => ({ entry, label: searchText(entry[field]) })).sort((a, b) => {
        if (!a.label || !b.label) return Number(Boolean(b.label)) - Number(Boolean(a.label));
        return compare(a.label, b.label);
      }).map(({ entry }) => entry);
    }
    return [...results].sort((a, b) => {
      if (sortMode === 'conflict') return Number(conflictKeys.has(b.key)) - Number(conflictKeys.has(a.key));
      const aValid = Number.isFinite(a.link.lag);
      const bValid = Number.isFinite(b.link.lag);

      if (!aValid || !bValid) return Number(bValid) - Number(aValid);
      return sortMode === 'lagAsc' ? a.link.lag - b.link.lag : b.link.lag - a.link.lag;
    });
  }, [conflictKeys, i18n?.language, i18n?.resolvedLanguage, results, sortMode]);
  useLayoutEffect(() => {
    const target = nextFocus.current;

    if (!target) return;
    nextFocus.current = null;
    if (!open || target.index >= limit || sortedResults[target.index]?.key !== target.key) return;
    const row = resultsList.current?.children.item(target.index);

    if (row instanceof HTMLElement) row.focus();
  }, [limit, open, sortedResults]);
  useLayoutEffect(() => {
    const trigger = collapseTrigger.current;

    if (!trigger) return;
    collapseTrigger.current = null;
    if (!open || limit !== PAGE_SIZE) return;
    const doc = trigger.ownerDocument;

    if (doc.activeElement === trigger || (!trigger.isConnected && doc.activeElement === doc.body)) {
      (moreButton.current ?? searchInput.current)?.focus();
    }
  }, [limit, open]);
  const formatNumber = new Intl.NumberFormat(i18n?.resolvedLanguage ?? i18n?.language);

  const displayed = sortedResults.slice(0, limit);
  const copyDisplayed = async () => {
    if (!displayed.length || copyInFlight.current) return;
    const label = (title: string) => title.replace(/\s+/gu, ' ').trim() || untitled;
    const lines = displayed.map((entry) => {
      const type = typeLabels.get(entry.link.type);
      const parts = [
        `${t('nativeTaskDependencies.conflictPredecessor')}: ${label(entry.fromTitle)}`,
        `${t('nativeTaskDependencies.conflictSuccessor')}: ${label(entry.toTitle)}`,
      ];

      if (type) parts.push(t(type));
      if (Number.isFinite(entry.link.lag) && entry.link.lag !== 0) {
        parts.push(`${t('timeline.link.lag')}: ${entry.link.lag > 0 ? '+' : ''}${formatNumber.format(entry.link.lag)}`);
      }
      if (conflictKeys.has(entry.key)) parts.push(t('timeline.dependencyList.conflict'));
      return parts.join(' · ');
    });

    copyInFlight.current = true;
    setCopying(true);
    try {
      await copyTextToClipboard([t('timeline.dependencyList.copyHeading'), ...lines].join('\n'));
      toast.success(t('timeline.dependencyList.copySuccess'));
    } catch {
      toast.error(t('timeline.dependencyList.copyFailed'));
    } finally {
      copyInFlight.current = false;
      setCopying(false);
    }
  };

  const resetFilters = () => {
    nextFocus.current = null;
    collapseTrigger.current = null;
    setQuery('');
    setSearchScope('either');
    setOnlyConflicts(false);
    setRelationType(undefined);
    setSourceFilter('all');
    setOffsetMode('all');
    setSortMode('view');
    setLimit(PAGE_SIZE);
  };
  const changeOpen = (next: boolean) => {
    if (next) {
      navigating.current = false;
      resetFilters();
    }
    setOpen(next);
  };
  const endpoint = (id: string, title: string) => {
    const label = title.trim() || untitled;

    if (!onOpenTask) return <bdi>{label}</bdi>;
    return (
      <button type='button' className='max-w-full break-words rounded text-start text-text-action underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2'
        aria-label={t('timeline.dependencyList.openTask', { title: label })}
        onClick={() => {
          navigating.current = true;
          changeOpen(false);
          onOpenTask(id);
        }}
      ><bdi>{label}</bdi></button>
    );
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type='button' size='sm' variant='outline' className='h-7' disabled={disabled || entries.length === 0}>
          {t('timeline.dependencyList.title')}
        </Button>
      </DialogTrigger>
      <DialogContent dir={i18n?.dir?.()} className='flex min-h-0 flex-col overflow-y-auto'
        onCloseAutoFocus={(event) => {
          // A task opened from the list owns focus; Escape goes back to the trigger.
          if (navigating.current) event.preventDefault();
        }}
      >
        <DialogHeader className='pe-10'>
          <DialogTitle>{t('timeline.dependencyList.title')}</DialogTitle>
          <DialogDescription>{t('timeline.dependencyList.description')}</DialogDescription>
        </DialogHeader>
        <label className='mb-1 text-sm text-text-secondary' htmlFor={searchId}>{t('timeline.dependencyList.search')}</label>
        <Input ref={searchInput} id={searchId} dir='auto' value={query} maxLength={120} onChange={(event) => {
          setQuery(event.target.value);
          setLimit(PAGE_SIZE);
        }} />
        {(query || searchScope !== 'either') && (
          <div className='mt-2 flex min-w-0 flex-wrap items-center gap-2 text-sm'>
            <label htmlFor={searchScopeId} className='text-text-secondary'>{t('timeline.dependencyList.searchScope')}</label>
            <select id={searchScopeId} value={searchScope}
              className='max-w-full rounded-200 border border-border-primary bg-fill-content px-2 py-1 text-text-primary'
              onChange={(event) => {
                const next = searchScopes.find((scope) => scope === event.currentTarget.value);
                if (!next) return;
                setSearchScope(next);
                setLimit(PAGE_SIZE);
              }}>
              {searchScopes.map((scope) => <option key={scope} value={scope}>
                {t(`timeline.dependencyList.searchScopes.${scope}`)}
              </option>)}
            </select>
          </div>
        )}
        <div className='mt-2 flex min-w-0 flex-wrap items-center gap-2 text-sm'>
          <label htmlFor={typeId} className='text-text-secondary'>{t('timeline.link.type')}</label>
          <select id={typeId} value={relationType ?? ''}
            className='max-w-full rounded-200 border border-border-primary bg-fill-content px-2 py-1 text-text-primary'
            onChange={(event) => {
              setRelationType(DEPENDENCY_TYPES.find(([type]) => String(type) === event.currentTarget.value)?.[0]);
              setLimit(PAGE_SIZE);
            }}
          >
            <option value=''>{t('timeline.dependencyList.allTypes')}</option>
            {DEPENDENCY_TYPES.map(([type, label]) => <option key={type} value={type}>{t(label)}</option>)}
          </select>
        </div>
        <div className='mt-2 flex min-w-0 flex-wrap items-center gap-2 text-sm'>
          <label htmlFor={offsetId} className='text-text-secondary'>{t('timeline.dependencyList.offset')}</label>
          <select id={offsetId} value={offsetMode}
            className='max-w-full rounded-200 border border-border-primary bg-fill-content px-2 py-1 text-text-primary'
            onChange={(event) => {
              const next = offsetModes.find((mode) => mode === event.currentTarget.value);
              if (!next) return;
              setOffsetMode(next);
              setLimit(PAGE_SIZE);
            }}>
            {offsetModes.map((mode) => <option key={mode} value={mode}>{t(`timeline.dependencyList.offsetModes.${mode}`)}</option>)}
          </select>
        </div>
        {showSourceFilter && (
          <div className='mt-2 flex min-w-0 flex-wrap items-center gap-2 text-sm'>
            <label htmlFor={sourceId} className='text-text-secondary'>{t('timeline.dependencyList.sourceFilter')}</label>
            <select id={sourceId} value={sourceFilter}
              className='max-w-full rounded-200 border border-border-primary bg-fill-content px-2 py-1 text-text-primary'
              onChange={(event) => {
                const next = sources.find((name) => name === event.currentTarget.value);

                if (!next) return;
                setSourceFilter(next);
                setLimit(PAGE_SIZE);
              }}>
              {sources.map((name) => <option key={name} value={name}>{t(`timeline.dependencyList.sources.${name}`)}</option>)}
            </select>
          </div>
        )}
        <div className='mt-2 flex w-fit items-center gap-2 text-sm text-text-primary'>
          <Switch id={conflictsId} checked={onlyConflicts} onCheckedChange={(checked) => {
            setOnlyConflicts(checked);
            setLimit(PAGE_SIZE);
          }} />
          <label htmlFor={conflictsId} className='cursor-pointer'>
            {t('timeline.dependencyList.onlyConflicts', { value: formatNumber.format(conflicts.length) })}
          </label>
        </div>
        <div className='mt-2 flex min-w-0 flex-wrap items-center gap-2 text-sm'>
          <label htmlFor={sortId} className='text-text-secondary'>{t('timeline.dependencyList.sort')}</label>
          <select id={sortId} value={sortMode}
            className='max-w-full rounded-200 border border-border-primary bg-fill-content px-2 py-1 text-text-primary'
            onChange={(event) => {
              const next = sortModes.find((mode) => mode === event.currentTarget.value);
              if (!next) return;
              setSortMode(next);
              setLimit(PAGE_SIZE);
            }}>
              {sortModes.map((mode) => <option key={mode} value={mode}>{t(`timeline.dependencyList.sortModes.${mode}`)}</option>)}
          </select>
        </div>
        {(query || searchScope !== 'either' || onlyConflicts || relationType !== undefined || sourceFilter !== 'all' || offsetMode !== 'all' || sortMode !== 'view') && (
          <Button type='button' size='sm' variant='outline' className='mt-2 self-start'
            onClick={() => { resetFilters(); searchInput.current?.focus(); }}>
            {t('timeline.dependencyList.clearFilters')}
          </Button>
        )}
        <p role='status' className='mt-2 text-sm text-text-secondary'>
          {results.length === 0
            ? onlyConflicts
              ? conflicts.length === 0
                ? t('timeline.dependencyList.noVisibleConflicts')
                : t('timeline.dependencyList.noMatchingConflicts')
              : t('timeline.dependencyList.empty')
            : results.length > PAGE_SIZE
              ? t('timeline.dependencyList.shownCount', {
                  shown: formatNumber.format(Math.min(limit, results.length)),
                  total: formatNumber.format(results.length),
                })
              : t('timeline.dependencyList.count', { value: formatNumber.format(results.length) })}
        </p>
        {displayed.length > 0 && (
          <Button type='button' size='sm' variant='outline' className='mt-2 self-start'
            loading={copying} onClick={() => void copyDisplayed()}>
            {t('timeline.dependencyList.copyDisplayed')}
          </Button>
        )}
        <ul ref={resultsList} id={resultsId} className='mt-2 space-y-2'>
          {displayed.map((entry) => (
            <li tabIndex={-1} className='min-w-0 rounded-200 border border-border-primary p-2 text-sm focus-visible:outline focus-visible:outline-2'
              key={entry.key}>
              <dl className='grid min-w-0 gap-1 break-words sm:grid-cols-2'>
                <div className='min-w-0'>
                  <dt className='text-xs text-text-secondary'>{t('nativeTaskDependencies.conflictPredecessor')}</dt>
                  <dd>{endpoint(entry.from, entry.fromTitle)}</dd>
                </div>
                <div className='min-w-0'>
                  <dt className='text-xs text-text-secondary'>{t('nativeTaskDependencies.conflictSuccessor')}</dt>
                  <dd>{endpoint(entry.to, entry.toTitle)}</dd>
                </div>
              </dl>
              <div className='mt-2 flex flex-wrap gap-2 text-xs'>
                {typeLabels.has(entry.link.type) && (
                  <span className='text-text-secondary'>{t(typeLabels.get(entry.link.type)!)}</span>
                )}
                {Number.isFinite(entry.link.lag) && entry.link.lag !== 0 && (
                  <span className='text-text-secondary'>
                    {t('timeline.link.lag')}: <bdi>{entry.link.lag > 0 ? '+' : ''}{formatNumber.format(entry.link.lag)}</bdi>
                  </span>
                )}
                {entry.source === 'native' && <span className='text-text-secondary'>{t('timeline.dependencyList.installed')}</span>}
                {conflictKeys.has(entry.key) && <span className='text-text-error'>{t('timeline.dependencyList.conflict')}</span>}
              </div>
            </li>
          ))}
        </ul>
        {(results.length > limit || displayed.length > PAGE_SIZE) && (
          <div className='mt-3 flex flex-wrap gap-2'>
            {results.length > limit && (
              <Button ref={moreButton} type='button' size='sm' variant='outline' aria-controls={resultsId}
                onClick={() => {
                  const next = sortedResults[limit];

                  if (!next) return;
                  nextFocus.current = { index: limit, key: next.key };
                  setLimit(limit + PAGE_SIZE);
                }}
              >{t('timeline.dependencyList.more')}</Button>
            )}
            {displayed.length > PAGE_SIZE && (
              <Button type='button' size='sm' variant='outline' aria-controls={resultsId}
                onClick={(event) => {
                  const trigger = event.currentTarget;

                  if (trigger.ownerDocument.activeElement === trigger) collapseTrigger.current = trigger;
                  nextFocus.current = null;
                  setLimit(PAGE_SIZE);
                }}
              >{t('nativeTaskDependencies.fewerLinks')}</Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
