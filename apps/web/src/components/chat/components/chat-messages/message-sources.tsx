import { ChevronDown, ExternalLink } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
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

    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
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
  const [viewNames, setViewNames] = useState<Record<string, string>>({});

  const appflowySourceIds = useMemo(
    () =>
      Array.from(
        new Set(
          sourceList
            .filter((source) => isAppFlowySource(source) && !source.title?.trim())
            .map((source) => getAppFlowySourceTarget(source).viewId)
        )
      ),
    [sourceList]
  );

  useEffect(() => {
    let cancelled = false;

    if (appflowySourceIds.length === 0) {
      setViewNames((current) => (Object.keys(current).length === 0 ? current : {}));
      return;
    }

    void Promise.all(
      appflowySourceIds.map(async (sourceId) => {
        const view = await getView(sourceId, false);

        return [sourceId, view?.name || ''] as const;
      })
    ).then((entries) => {
      if (!cancelled) {
        setViewNames(Object.fromEntries(entries));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [appflowySourceIds, getView]);

  return useMemo(
    () =>
      sourceList.map((metadata) => {
        const appflowyTarget = isAppFlowySource(metadata) ? getAppFlowySourceTarget(metadata) : undefined;
        const sourceLabel = getMessageSourceLabel(metadata);
        const label =
          (metadata.title?.trim() ? sourceLabel : appflowyTarget && viewNames[appflowyTarget.viewId]) || sourceLabel;

        return { metadata, label };
      }),
    [sourceList, viewNames]
  );
}

export function ResolvedMessageSources({ sources }: { sources: ResolvedMessageSource[] }) {
  const { onOpenView } = useChatContext();
  const { t } = useTranslation();
  const id = useId();
  const [desktopExpanded, setDesktopExpanded] = useState(true);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const isExpanded = mobileExpanded || desktopExpanded;
  const terms = normalizeDatabaseSearchText(query).split(/\s+/).filter(Boolean);
  const visibleSources = terms.length === 0 ? sources : sources.filter(({ label, metadata }) => {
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
        {isExpanded && (sources.length >= 4 || query) && (
          <div className='basis-full'>
            <label htmlFor={`${id}-source-search`} className='sr-only'>{t('chat.sources.searchName')}</label>
            <Input id={`${id}-source-search`} type='search' dir='auto' maxLength={120} value={query}
              placeholder={t('chat.sources.searchName')} className='h-8 max-w-sm'
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
          </div>
        )}
        {isExpanded && terms.length > 0 && visibleSources.length === 0 && (
          <p role='status' className='basis-full text-sm text-text-secondary'>{t('chat.sources.noNameMatches')}</p>
        )}
        {isExpanded && visibleSources.map(({ metadata: source, label }) => {
            const webUrl = getSafeWebSourceUrl(source);
            const appflowyTarget = isAppFlowySource(source) ? getAppFlowySourceTarget(source) : undefined;
            const displayLabel = label || t('chat.view.placeholder');
            const key = `${source.source}:${source.id}:${source.database_row_id || ''}`;
            const content = (
              <>
                {source.source === 'web' ? <ExternalLink className={'h-4 w-4'} /> : <DocumentIcon />}
                <bdi className='truncate text-foreground'>{displayLabel}</bdi>
              </>
            );

            return (
              <Tooltip key={key}>
                <TooltipTrigger asChild>
                  {webUrl ? (
                    <Button asChild variant={'ghost'} className={'max-w-[160px] overflow-hidden'}>
                      <a href={webUrl} target={'_blank'} rel={'noopener noreferrer'}>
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
                      disabled={!isAppFlowySource(source)}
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
