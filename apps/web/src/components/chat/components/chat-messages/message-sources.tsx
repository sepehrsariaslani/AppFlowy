import { ChevronDown, ExternalLink } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { normalizeDatabaseSearchText } from '@/application/database-yjs/search-normalization';
import { ReactComponent as DocumentIcon } from '@/assets/icons/page.svg';
import { useChatContext } from '@/components/chat/chat/context';
import { useViewLoader } from '@/components/chat/provider/view-loader-provider';
import { ChatMessageMetadata } from '@/components/chat/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

const EMPTY_MESSAGE_SOURCES: ChatMessageMetadata[] = [];

export interface ResolvedMessageSource {
  metadata: ChatMessageMetadata;
  label: string;
}

export function getMessageSourceLabel(source: ChatMessageMetadata): string {
  return source.title?.trim() || source.name.trim() || source.id;
}

export function getSafeWebSourceUrl(source: ChatMessageMetadata): string | null {
  if (source.source !== 'web') return null;

  try {
    const url = new URL(source.id);

    return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function isAppFlowySource(source: ChatMessageMetadata): boolean {
  // Empty and unknown source values are legacy AppFlowy document metadata.
  return source.source !== 'web' && source.source !== 'local_file';
}

export function getAppFlowySourceTarget(source: ChatMessageMetadata): { viewId: string; rowId?: string } {
  return {
    viewId: source.database_view_id || source.id,
    rowId: source.database_row_id || undefined,
  };
}

export function useResolvedMessageSources(sources?: ChatMessageMetadata[]): ResolvedMessageSource[] {
  const { getView } = useViewLoader();
  const sourceList = sources ?? EMPTY_MESSAGE_SOURCES;
  const sourceKey = useMemo(
    () => JSON.stringify(Array.from(new Set(sourceList
      .filter((source) => isAppFlowySource(source) && !source.title?.trim())
      .map((source) => getAppFlowySourceTarget(source).viewId)
      .filter(Boolean))).sort()),
    [sourceList]
  );
  const lookup = useMemo(() => ({ getView, ids: JSON.parse(sourceKey) as string[] }), [getView, sourceKey]);
  const [resolved, setResolved] = useState<{ lookup: typeof lookup; names: ReadonlyMap<string, string> }>();

  useEffect(() => {
    let cancelled = false;

    for (const id of lookup.ids) {
      void (async () => {
        try {
          const view = await lookup.getView(id, false);
          const name = view?.name?.trim();
          if (!name || cancelled) return;
          setResolved((current) => {
            const names = new Map(current && current.lookup === lookup ? current.names : undefined);
            names.set(id, name);
            return { lookup, names };
          });
        } catch {
          // Keep this citation's own label; a failed lookup must not block other sources.
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [lookup]);

  const viewNames = resolved && resolved.lookup === lookup ? resolved.names : undefined;
  return useMemo(
    () =>
      sourceList.map((metadata) => {
        const appflowyTarget = isAppFlowySource(metadata) ? getAppFlowySourceTarget(metadata) : undefined;
        const sourceLabel = getMessageSourceLabel(metadata);
        const label =
          (metadata.title?.trim() ? sourceLabel : appflowyTarget && viewNames?.get(appflowyTarget.viewId)) || sourceLabel;

        return { metadata, label };
      }),
    [sourceList, viewNames]
  );
}

const sourceKinds = ['workspace', 'web', 'local'] as const;
type SourceKind = (typeof sourceKinds)[number];
const sourceKindLabel = {
  workspace: 'chat.sources.kindWorkspace',
  web: 'chat.sources.kindWeb',
  local: 'chat.sources.kindLocal',
} as const;

function getSourceKind(source: ChatMessageMetadata): SourceKind {
  return source.source === 'web' ? 'web' : source.source === 'local_file' ? 'local' : 'workspace';
}

export function ResolvedMessageSources({ sources }: { sources: ResolvedMessageSource[] }) {
  const { onOpenView } = useChatContext();
  const { t } = useTranslation();
  const id = useId();
  const [desktopExpanded, setDesktopExpanded] = useState(true);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const [searchUsed, setSearchUsed] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const clearQuery = () => {
    setQuery('');
    searchInput.current?.focus();
  };
  const [kind, setKind] = useState<SourceKind | ''>('');
  const isExpanded = mobileExpanded || desktopExpanded;
  const availableKinds = new Set(sources.map(({ metadata }) => getSourceKind(metadata)));
  const terms = normalizeDatabaseSearchText(query).split(/\s+/).filter(Boolean);
  const visibleSources = sources.map((source, position) => ({ ...source, position })).filter(({ label, metadata }) => {
    if (kind && getSourceKind(metadata) !== kind) return false;
    if (terms.length === 0) return true;
    if (!label || label === metadata.id) return false;
    const name = normalizeDatabaseSearchText(label);
    return terms.every((term) => name.includes(term));
  });
  const label = t('chat.sources.label', { sourceCount: sources.length });

  const controls = [
    { mode: 'desktop', expanded: desktopExpanded, toggle: () => setDesktopExpanded((value) => !value), classes: 'hidden sm:inline-flex' },
    { mode: 'mobile', expanded: mobileExpanded, toggle: () => setMobileExpanded((value) => !value), classes: 'inline-flex min-h-11 sm:hidden' },
  ];

  return (
    <div className='flex min-w-0 flex-col pb-2'>
      {controls.map(({ mode, expanded, toggle, classes }) => (
        <Button
          key={mode}
          type='button'
          data-testid={`chat-source-toggle-${mode}`}
          aria-expanded={expanded}
          aria-controls={id}
          onClick={toggle}
          variant='link'
          className={cn('w-full justify-start gap-1.5 px-0 text-foreground !no-underline opacity-60 hover:text-primary', classes)}
        >
          <span>{label}</span>
          <ChevronDown aria-hidden className={cn('h-4 w-4', expanded && 'rotate-180')} />
        </Button>
      ))}
      <div
        id={id}
        className={cn(
          'min-w-0 flex-wrap items-start gap-2',
          mobileExpanded ? 'flex' : 'hidden',
          desktopExpanded ? 'sm:flex' : 'sm:hidden'
        )}
      >
        {isExpanded && (availableKinds.size > 1 || kind) && (
          <label className='flex basis-full flex-wrap items-center gap-2 text-sm text-text-secondary'>
            {t('chat.sources.filterKind')}
            <select value={kind}
              className='h-8 max-w-full rounded border border-border-primary bg-transparent px-2 text-text-primary'
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (value === '' || value === 'workspace' || value === 'web' || value === 'local') setKind(value);
              }}>
              <option value=''>{t('chat.sources.kindAll')}</option>
              {sourceKinds.filter((value) => availableKinds.has(value) || kind === value).map((value) => (
                <option key={value} value={value} disabled={!availableKinds.has(value)}>{t(sourceKindLabel[value])}</option>
              ))}
            </select>
          </label>
        )}
        {isExpanded && (sources.length >= 4 || searchUsed) && (
          <div className='flex basis-full flex-wrap items-center gap-2'>
            <label htmlFor={`${id}-source-search`} className='sr-only'>{t('chat.sources.searchName')}</label>
            <Input ref={searchInput} id={`${id}-source-search`} type='search' dir='auto' maxLength={120} value={query}
              placeholder={t('chat.sources.searchName')} className='h-8 min-w-0 max-w-sm flex-1'
              onChange={(event) => {
                setSearchUsed(true);
                setQuery(event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing || !query) return;
                event.preventDefault();
                event.stopPropagation();
                clearQuery();
              }}
            />
            {query && <Button type='button' variant='ghost' size='sm' onClick={clearQuery}>
              {t('search.clear')}
            </Button>}
          </div>
        )}
        {isExpanded && (terms.length > 0 || kind) && visibleSources.length === 0 && (
          <p role='status' className='basis-full text-sm text-text-secondary'>
            {t(kind ? 'chat.sources.noFilteredMatches' : 'chat.sources.noNameMatches')}
          </p>
        )}
        {isExpanded && visibleSources.map(({ metadata: source, label, position }) => {
            const webUrl = getSafeWebSourceUrl(source);
            const appflowyTarget = isAppFlowySource(source) ? getAppFlowySourceTarget(source) : undefined;
            const displayLabel = label || t('chat.view.placeholder');
            // The same target may have several citations in one answer.
            const key = JSON.stringify([source.source, source.id, source.database_view_id, source.database_row_id, source.citation_id, position]);
            const host = webUrl ? new URL(webUrl).host : undefined;
            const hostId = `${id}-source-host-${position}`;
            if (!webUrl && (!appflowyTarget || !onOpenView)) {
              const reason = source.source === 'local_file' ? 'chat.sources.localUnavailable'
                : source.source === 'web' ? 'chat.sources.webUnavailable' : 'chat.sources.workspaceUnavailable';
              const webTitle = source.title?.trim();
              const name = source.source === 'web' && (!webTitle || webTitle === source.id)
                ? t('chat.sources.kindWeb')
                : displayLabel;
              return (
                <div key={key} className='max-w-full rounded border border-border-primary px-2 py-1 text-xs'>
                  <bdi className='block break-words text-text-primary'>{name}</bdi>
                  <span className='text-text-secondary'>{t(reason)}</span>
                </div>
              );
            }
            const content = (
              <>
                {source.source === 'web' ? <ExternalLink className={'h-4 w-4'} /> : <DocumentIcon />}
                <span className='min-w-0 text-start'>
                  <bdi className='block truncate text-foreground'>{displayLabel}</bdi>
                  {host && <bdi id={hostId} dir='ltr' className='block truncate text-xs text-text-secondary'>{host}</bdi>}
                </span>
              </>
            );

            return (
              <Tooltip key={key}>
                <TooltipTrigger asChild>
                  {webUrl ? (
                    <Button asChild variant={'ghost'} className='h-auto min-h-9 max-w-full overflow-hidden py-1'>
                      <a href={webUrl} target='_blank' rel='noopener noreferrer' aria-label={displayLabel} aria-describedby={hostId}>
                        {content}
                      </a>
                    </Button>
                  ) : (
                    <Button
                      type='button'
                      onClick={
                        appflowyTarget
                          ? () => {
                              if (appflowyTarget.rowId) {
                                onOpenView?.(appflowyTarget.viewId, appflowyTarget.rowId);
                              } else {
                                onOpenView?.(appflowyTarget.viewId);
                              }
                            }
                          : undefined
                      }
                      variant={'ghost'}
                      className={'max-w-[160px] overflow-hidden'}
                    >
                      {content}
                    </Button>
                  )}
                </TooltipTrigger>
                <TooltipContent>{displayLabel}</TooltipContent>
              </Tooltip>
            );
          })}
      </div>
    </div>
  );
}

function MessageSources({ sources }: { sources: ChatMessageMetadata[] }) {
  const resolvedSources = useResolvedMessageSources(sources);

  return <ResolvedMessageSources sources={resolvedSources} />;
}

export default MessageSources;
