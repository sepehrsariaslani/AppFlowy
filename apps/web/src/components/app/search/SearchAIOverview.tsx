import { EditorProvider } from '@appflowyinc/editor';
import Popover from '@mui/material/Popover';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import { View } from '@/application/types';
import { normalizeDatabaseSearchText } from '@/application/database-yjs/search-normalization';
import { ReactComponent as AISearchingIcon } from '@/assets/icons/ai_searching_icon.svg';
import { ReactComponent as ChatAIPageIcon } from '@/assets/icons/chat_ai_page.svg';
import { ReactComponent as HomeAIChatIcon } from '@/assets/icons/m_home_ai_chat_icon.svg';
import { ReactComponent as ToolbarLinkIcon } from '@/assets/icons/m_toolbar_link.svg';
import PageIcon from '@/components/_shared/view-icon/PageIcon';
import type { AIChatRagSource } from '@/components/ai-chat/rag-scope';
import { useToView } from '@/components/app/app.hooks';
import { AnswerMd } from '@/components/chat/components/chat-messages/answer-md';
import { Input } from '@/components/ui/input';
import { useAppLocale } from '@/i18n/useAppLocale';
import { cn } from '@/lib/utils';

export interface SearchOverviewSource {
  id: string;
  name: string;
  targetViewId: string;
  targetRowId?: string | null;
  ragId: string;
  ownerViewId?: string;
  ownerDatabaseId?: string;
  view?: View;
}

interface SearchAIOverviewProps {
  askingAI: boolean;
  canAskFollowUp: boolean;
  loading: boolean;
  onStopSummary?: () => void;
  query: string;
  sources: SearchOverviewSource[];
  reportedSourceCount?: number;
  summary?: {
    content: string;
    highlights?: string;
  } | null;
  onAskAI: (sources?: AIChatRagSource[]) => void;
  onClose: () => void;
}

export function MarkdownSummary({
  content,
  sources,
  reportedSourceCount,
  onClose,
}: {
  content: string;
  sources: SearchOverviewSource[];
  reportedSourceCount?: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [answerVersion, setAnswerVersion] = useState({ content, revision: 0 });
  const answerChanged = answerVersion.content !== content;
  const revision = answerVersion.revision + (answerChanged ? 1 : 0);

  // Remount answer-specific controls without using answer text as sibling keys.
  if (answerChanged) setAnswerVersion({ content, revision });

  const [expanded, setExpanded] = useState(false);
  const [openSources, setOpenSources] = useState<{ anchor: HTMLElement; answer: string } | null>(null);
  const anchorEl = openSources?.answer === content ? openSources.anchor : null;

  useEffect(() => {
    setOpenSources((current) => current?.answer === content ? current : null);
  }, [content]);

  const locale = useAppLocale();
  const listId = useId();
  const summaryId = useId();
  const renderedAnswer = useRef<HTMLDivElement>(null);
  const formatCount = new Intl.NumberFormat(locale);
  const missing = Math.max(0, (reportedSourceCount ?? sources.length) - sources.length);
  const isLong = content.length > 520;

  return (
    <>
      <div
        id={summaryId}
        ref={renderedAnswer}
        className={cn(
          'break-words text-sm leading-[22px] text-text-primary',
          !expanded && isLong && 'max-h-[110px] overflow-hidden'
        )}
      >
        <EditorProvider key={`markdown-${revision}`}>
          <AnswerMd mdContent={content} />
        </EditorProvider>
      </div>
      {isLong && (
        <button
          type='button'
          aria-expanded={expanded}
          aria-controls={summaryId}
          className='mt-2 rounded text-sm text-text-secondary hover:underline focus-visible:outline focus-visible:outline-2'
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded
            ? t('commandPalette.aiCollapseOverview', { defaultValue: 'Collapse overview' })
            : t('search.seeMore', { defaultValue: 'See more' })}
        </button>
      )}
      <OverviewCopyButton key={`copy-${revision}`} renderedAnswer={renderedAnswer} />
      {sources.length > 0 && (
        <button
          type='button'
          aria-expanded={Boolean(anchorEl)}
          aria-controls={anchorEl ? listId : undefined}
          className='mt-2 flex w-fit items-center gap-1.5 rounded-[8px] border border-border-primary px-2 py-1 text-sm text-text-primary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2'
          onClick={(event) => setOpenSources({ anchor: event.currentTarget, answer: content })}
        >
          <ToolbarLinkIcon aria-hidden='true' className='h-4 w-4' />
          {t('commandPalette.aiOpenableSources', {
            total: formatCount.format(sources.length),
            defaultValue: 'Open sources ({{total}})',
          })}
        </button>
      )}
      {missing > 0 && (
        <p className='mt-1 text-sm text-text-secondary' role='status'>
          {t('commandPalette.aiUnavailableSources', {
            total: formatCount.format(missing),
            defaultValue: 'Some cited sources currently cannot be opened ({{total}}).',
          })}
        </p>
      )}
      {reportedSourceCount === 0 && sources.length === 0 && (
        <p className='mt-1 text-sm text-text-secondary'>
          {t('commandPalette.aiNoCitedSources', { defaultValue: 'No sources were reported for this answer.' })}
        </p>
      )}
      {sources.length > 0 && (
        <ReferenceSources
          key={`sources-${revision}`}
          listId={listId}
          anchorEl={anchorEl}
          onClosePopover={() => setOpenSources(null)}
          onCloseSearch={onClose}
          sources={sources}
        />
      )}
    </>
  );
}

function OverviewCopyButton({ renderedAnswer }: { renderedAnswer: RefObject<HTMLDivElement> }) {
  const { t } = useTranslation();
  const [copyState, setCopyState] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle');

  const copyAnswer = async () => {
    const node = renderedAnswer.current;
    const text = (node?.innerText ?? '').trim();
    if (!text) {
      setCopyState('failed');
      return;
    }
    setCopyState('copying');
    try {
      await navigator.clipboard.writeText(text);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };

  return (
    <>
      <button type='button' disabled={copyState === 'copying'}
        className='mt-2 block rounded px-2 py-1 text-sm text-text-action hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2'
        onClick={() => void copyAnswer()}>
        {t('commandPalette.aiCopyOverview', { defaultValue: 'Copy overview text' })}
      </button>
      {copyState === 'copied' && <p role='status' className='mt-1 text-xs text-text-secondary'>
        {t('commandPalette.aiOverviewCopied', { defaultValue: 'Overview copied.' })}
      </p>}
      {copyState === 'failed' && <p role='status' className='mt-1 text-xs text-text-error'>
        {t('commandPalette.aiOverviewCopyFailed', { defaultValue: 'Could not copy the overview.' })}
      </p>}
    </>
  );
}

function ReferenceSources({
  listId,
  anchorEl,
  onClosePopover,
  onCloseSearch,
  sources,
}: {
  listId: string;
  anchorEl: HTMLElement | null;
  onClosePopover: () => void;
  onCloseSearch: () => void;
  sources: SearchOverviewSource[];
}) {
  const { t, i18n } = useTranslation();
  const navigateToView = useToView();
  const [query, setQuery] = useState('');
  const searchId = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  const open = Boolean(anchorEl);
  const direction = i18n?.dir?.() === 'rtl' ? 'rtl' : 'ltr';
  const horizontal = direction === 'rtl' ? 'right' : 'left';
  const terms = normalizeDatabaseSearchText(query).split(/\s+/).filter(Boolean);
  const visibleSources = terms.length === 0 ? sources : sources.filter(({ name }) => {
    const normalized = normalizeDatabaseSearchText(name);

    return terms.every((term) => normalized.includes(term));
  });
  const handleClose = () => {
    setQuery('');
    onClosePopover();
  };

  return (
    <Popover
      open={open}
      anchorEl={anchorEl}
      onClose={handleClose}
      anchorOrigin={{ vertical: 'bottom', horizontal }}
      transformOrigin={{ vertical: 'top', horizontal }}
      slotProps={{
        paper: {
          dir: direction,
          className: 'mt-1 max-h-[420px] w-[360px] max-w-[calc(100vw-32px)] overflow-hidden rounded-[8px] bg-surface-primary p-2 shadow-menu',
        },
      }}
    >
      <div className='px-2 py-1 text-sm font-medium text-text-secondary'>
        {t('commandPalette.aiOverviewSource', { defaultValue: 'Reference sources' })}
      </div>
      {(sources.length >= 4 || query.length > 0) && (
        <div className='px-2 pb-2'>
          <label htmlFor={searchId} className='mb-1 block text-xs text-text-secondary'>
            {t('commandPalette.aiSearchSourceNames', { defaultValue: 'Search cited source names' })}
          </label>
          <div className='flex min-w-0 flex-wrap items-center gap-2'>
            <Input ref={searchInput} id={searchId} type='search' dir='auto' maxLength={120} aria-controls={listId} value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
              className='h-8 min-w-0 flex-1'
            />
            {query && (
              <button type='button' className='min-h-8 shrink-0 rounded px-2 text-sm text-text-action hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2'
                onClick={() => {
                  setQuery('');
                  searchInput.current?.focus();
                }}>
                {t('commandPalette.aiClearSourceSearch', { defaultValue: 'Clear source search' })}
              </button>
            )}
          </div>
        </div>
      )}
      {visibleSources.length === 0 && (
        <p role='status' className='px-2 pb-2 text-sm text-text-secondary'>
          {t('commandPalette.aiNoSourceNameMatches', { defaultValue: 'No openable source matches this name.' })}
        </p>
      )}
      <ul id={listId} className='appflowy-scroller m-0 max-h-[320px] list-none overflow-y-auto p-0'>
        {visibleSources.map((source) => (
          <li key={source.id}>
            <button
              type='button'
              className='flex w-full items-start gap-2 rounded-[8px] px-2 py-3 text-start hover:bg-fill-content-hover'
              onClick={() => {
                handleClose();
                onCloseSearch();
                void navigateToView(source.targetViewId, source.targetRowId || undefined);
              }}
            >
              <span className='flex h-5 w-5 shrink-0 items-center justify-center'>
                {source.view ? (
                  <PageIcon view={source.view} className='h-5 w-5' />
                ) : (
                  <ToolbarLinkIcon className='h-4 w-4 text-icon-primary' />
                )}
              </span>
              <bdi className='min-w-0 flex-1 whitespace-normal [overflow-wrap:anywhere] text-sm text-text-primary' dir='auto'>{source.name}</bdi>
            </button>
          </li>
        ))}
      </ul>
    </Popover>
  );
}

function AskAIButton({ askingAI, query, onAskAI }: { askingAI: boolean; query: string; onAskAI: () => void }) {
  const { t } = useTranslation();

  return (
    <button
      type='button'
      disabled={askingAI}
      className='flex w-full items-center gap-2 rounded-[8px] p-3 text-start hover:bg-fill-content-hover disabled:cursor-default disabled:opacity-60'
      onClick={onAskAI}
    >
      <HomeAIChatIcon className='h-5 w-5 shrink-0' />
      <span className='min-w-0 flex-1 truncate text-sm leading-[22px] text-text-primary'>
        {query ? (
          <>
            {t('search.askAIFor', { defaultValue: 'Ask AI for' })} <bdi dir='auto' className='font-medium'>{`"${query}"`}</bdi>
          </>
        ) : (
          t('search.askAIAnything', { defaultValue: 'Ask AI anything' })
        )}
      </span>
    </button>
  );
}

export function SearchAIOverview({
  askingAI,
  canAskFollowUp,
  loading,
  onStopSummary,
  query,
  sources,
  reportedSourceCount,
  summary,
  onAskAI,
  onClose,
}: SearchAIOverviewProps) {
  const { t } = useTranslation();

  if (loading) {
    return (
      <div className='px-2 py-1'>
        <div className='flex flex-wrap items-center gap-2 p-3 text-sm leading-[22px] text-text-secondary'>
          <HomeAIChatIcon aria-hidden='true' className='h-5 w-5 shrink-0' />
          <span role='status'>{t('commandPalette.aiPreparingOverview', { defaultValue: 'Preparing AI overview…' })}</span>
          {onStopSummary && (
            <button type='button' onClick={onStopSummary}
              className='ms-auto rounded-md border border-border-primary px-2 py-1 text-text-primary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2'
            >
              {t('commandPalette.aiStopOverview', { defaultValue: 'Stop waiting for overview' })}
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!summary?.content) {
    return (
      <div className='px-2 py-1'>
        <AskAIButton askingAI={askingAI} query={query} onAskAI={() => onAskAI()} />
      </div>
    );
  }

  return (
    <section aria-label={t('commandPalette.aiOverview', { defaultValue: 'AI overview' })} className='px-2 pb-5 pt-3'>
      <div className='mb-3 flex items-center gap-2 text-sm font-medium leading-[22px] tracking-[0.2px] text-text-secondary'>
        <AISearchingIcon className='h-5 w-5 shrink-0' />
        <span>{t('commandPalette.aiOverview', { defaultValue: 'AI overview' })}</span>
      </div>
      <MarkdownSummary
        key={query}
        content={summary.content}
        sources={sources}
        reportedSourceCount={reportedSourceCount}
        onClose={onClose}
      />
      {canAskFollowUp && (
        <button
          type='button'
          disabled={askingAI}
          className={cn(
            'mt-3 inline-flex h-8 w-36 items-center justify-center gap-1.5 rounded-[16px] border border-border-primary px-3 py-1.5 text-sm font-medium leading-[22px] text-text-primary',
            'hover:bg-fill-content-hover disabled:cursor-default disabled:opacity-60'
          )}
          onClick={() =>
            onAskAI(
              sources.map((source) => ({
                ragId: source.ragId,
                ownerViewId: source.ownerViewId,
                ownerDatabaseId: source.ownerDatabaseId,
              }))
            )
          }
        >
          <ChatAIPageIcon className='h-5 w-5 shrink-0 text-icon-primary' />
          {t('commandPalette.aiAskFollowUp', { defaultValue: 'Ask follow-up' })}
        </button>
      )}
    </section>
  );
}
