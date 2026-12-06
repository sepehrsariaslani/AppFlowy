import { EditorProvider } from '@appflowyinc/editor';
import Popover from '@mui/material/Popover';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { View } from '@/application/types';
import { ReactComponent as AISearchingIcon } from '@/assets/icons/ai_searching_icon.svg';
import { ReactComponent as ChatAIPageIcon } from '@/assets/icons/chat_ai_page.svg';
import { ReactComponent as HomeAIChatIcon } from '@/assets/icons/m_home_ai_chat_icon.svg';
import { ReactComponent as ToolbarLinkIcon } from '@/assets/icons/m_toolbar_link.svg';
import PageIcon from '@/components/_shared/view-icon/PageIcon';
import type { AIChatRagSource } from '@/components/ai-chat/rag-scope';
import { useToView } from '@/components/app/app.hooks';
import { AnswerMd } from '@/components/chat/components/chat-messages/answer-md';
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
  const [expanded, setExpanded] = useState(false);
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const locale = useAppLocale();
  const listId = useId();
  const formatCount = new Intl.NumberFormat(locale);
  const missing = Math.max(0, (reportedSourceCount ?? sources.length) - sources.length);
  const isLong = content.length > 520;

  return (
    <>
      <div
        className={cn(
          'break-words text-sm leading-[22px] text-text-primary',
          !expanded && isLong && 'max-h-[110px] overflow-hidden'
        )}
      >
        <EditorProvider>
          <AnswerMd mdContent={content} />
        </EditorProvider>
      </div>
      {isLong && !expanded && (
        <button
          type='button'
          className='mt-2 text-sm text-text-secondary hover:underline'
          onClick={() => setExpanded(true)}
        >
          {` ...${t('search.seeMore', { defaultValue: 'See more' })}`}
        </button>
      )}
      {sources.length > 0 && (
        <button
          type='button'
          aria-expanded={Boolean(anchorEl)}
          aria-controls={anchorEl ? listId : undefined}
          className='mt-2 flex w-fit items-center gap-1.5 rounded-[8px] border border-border-primary px-2 py-1 text-sm text-text-primary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2'
          onClick={(event) => setAnchorEl(event.currentTarget)}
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
          listId={listId}
          anchorEl={anchorEl}
          onClosePopover={() => setAnchorEl(null)}
          onCloseSearch={onClose}
          sources={sources}
        />
      )}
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
  const { t } = useTranslation();
  const navigateToView = useToView();
  const open = Boolean(anchorEl);

  return (
    <Popover
      open={open}
      anchorEl={anchorEl}
      onClose={onClosePopover}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      slotProps={{
        paper: {
          className: 'mt-1 max-h-[420px] w-[360px] max-w-[calc(100vw-32px)] overflow-hidden rounded-[8px] bg-surface-primary p-2 shadow-menu',
        },
      }}
    >
      <div className='px-2 py-1 text-sm font-medium text-text-secondary'>
        {t('commandPalette.aiOverviewSource', { defaultValue: 'Reference sources' })}
      </div>
      <ul id={listId} className='appflowy-scroller m-0 max-h-[360px] list-none overflow-y-auto p-0'>
        {sources.map((source) => (
          <li key={source.id}>
            <button
              type='button'
              className='flex w-full items-start gap-2 rounded-[8px] px-2 py-3 text-start hover:bg-fill-content-hover'
              onClick={() => {
                onClosePopover();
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
              <span className='min-w-0 flex-1 truncate text-sm text-text-primary' dir='auto'>{source.name}</span>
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
      className='flex w-full items-center gap-2 rounded-[8px] p-3 text-left hover:bg-fill-content-hover disabled:cursor-default disabled:opacity-60'
      onClick={onAskAI}
    >
      <HomeAIChatIcon className='h-5 w-5 shrink-0' />
      <span className='min-w-0 flex-1 truncate text-sm leading-[22px] text-text-primary'>
        {query ? (
          <>
            {t('search.askAIFor', { defaultValue: 'Ask AI for' })} <span className='font-medium'>{`"${query}"`}</span>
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
        <div className='flex items-center gap-2 p-3 text-sm leading-[22px] text-text-secondary'>
          <HomeAIChatIcon className='h-5 w-5 shrink-0' />
          <span>{t('search.searching', { defaultValue: 'Searching...' })}</span>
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
