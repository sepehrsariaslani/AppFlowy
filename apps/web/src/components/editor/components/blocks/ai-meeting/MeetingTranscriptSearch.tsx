import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Element, type Node } from 'slate';

import { normalizeDatabaseSearchText } from '@/application/database-yjs/search-normalization';
import { CustomEditor } from '@/application/slate-yjs/command';
import { BlockType } from '@/application/types';
import { notify } from '@/components/_shared/notify';
import { Input } from '@/components/ui/input';
import { useAppLocale } from '@/i18n/useAppLocale';

import { formatTimestamp, stripTranscriptReferences } from './ai-meeting.utils';

const ENTRY_LIMIT = 20;
const emptyTimeDraft = { from: '', to: '' };

function parseMeetingOffset(text: string): number | undefined {
  const match = /^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})$/u.exec(normalizeDatabaseSearchText(text.trim()));
  if (!match) return;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  if (minutes > 59 || seconds > 59) return;
  return hours * 3600 + minutes * 60 + seconds;
}

function formatTranscriptResult(name: string, transcript: string, timestamp?: string) {
  const label = stripTranscriptReferences(name).replace(/\s+/g, ' ').trim();
  const time = timestamp ? '[' + timestamp + '] ' : '';
  return time + (label ? label + ': ' + transcript : transcript);
}

export function MeetingTranscriptSearch({ node, resolveSpeakerName, onJump, onDownloadVisible }: {
  node: Node;
  resolveSpeakerName: (id?: string) => string;
  onJump: (id: string, keyboardSource?: HTMLButtonElement) => boolean;
  onDownloadVisible: (text: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useAppLocale();
  const inputId = useId();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const speakerInputId = useId();
  const timeErrorId = useId();
  const timeFromInputRef = useRef<HTMLInputElement>(null);
  const [speakerFilter, setSpeakerFilter] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(ENTRY_LIMIT);
  const resultsRef = useRef<HTMLUListElement>(null);
  const nextMatchFocus = useRef<{ index: number; id: string; trigger: HTMLButtonElement }>();
  const [includeTimes, setIncludeTimes] = useState(false);
  const [openedId, setOpenedId] = useState<string>();
  const [timeDraft, setTimeDraft] = useState(emptyTimeDraft);
  const [timeError, setTimeError] = useState<'from' | 'to' | 'both' | null>(null);
  const [timeFilter, setTimeFilter] = useState<{ start?: number; end?: number } | null>(null);
  const terms = normalizeDatabaseSearchText(query).split(/\s+/).filter(Boolean);
  const entries = useMemo(() => {
    if (!Element.isElement(node)) return [];
    return node.children.flatMap((child) => {
      if (!Element.isElement(child) || child.type !== BlockType.AIMeetingSpeakerBlock ||
          typeof child.blockId !== 'string' || !child.blockId) return [];
      const data = child.data as Record<string, unknown> | undefined;
      const rawSpeaker = data?.speaker_id ?? data?.speakerId;
      const speakerId = typeof rawSpeaker === 'string' && rawSpeaker.trim() ? rawSpeaker : undefined;
      const speakerKey = speakerId === undefined ? 'unlabeled' : `speaker:${speakerId}`;
      const name = resolveSpeakerName(speakerId);
      const transcript = stripTranscriptReferences(
        child.children.map((block) => CustomEditor.getBlockTextContent(block).trim()).filter(Boolean).join(' ')
      ).trim();
      if (!transcript) return [];
      const start = data?.timestamp;
      const startSecond = typeof start === 'number' && start >= 0 && Number.isSafeInteger(Math.floor(start))
        ? Math.floor(start) : null;
      const timestamp = startSecond === null ? '' : formatTimestamp(startSecond);
      return [{ id: child.blockId, speakerKey, name, transcript, indexed: normalizeDatabaseSearchText(`${name} ${transcript}`),
        timestamp, startSecond }];
    });
  }, [node, resolveSpeakerName]);
  const speakers = useMemo(() => {
    const known = new Map<string, string>();
    const nameCounts = new Map<string, number>();
    for (const { speakerKey, name } of entries) {
      if (known.has(speakerKey)) continue;
      known.set(speakerKey, name);
      nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
    }
    const seen = new Map<string, number>();
    return Array.from(known, ([key, name]) => {
      const occurrence = (seen.get(name) ?? 0) + 1;
      seen.set(name, occurrence);
      return { key, name, occurrence: (nameCounts.get(name) ?? 0) > 1 ? occurrence : null };
    });
  }, [entries]);
  useLayoutEffect(() => {
    const pending = nextMatchFocus.current;

    if (!pending) return;
    nextMatchFocus.current = undefined;
    const doc = pending.trigger.ownerDocument;
    const active = doc.activeElement;

    if (active !== pending.trigger && (pending.trigger.isConnected || active !== doc.body)) return;
    const row = resultsRef.current?.children.item(pending.index);
    const button = row?.getAttribute('data-transcript-match-id') === pending.id ? row?.querySelector('button') : null;

    if (button) button.focus();
    else if (!pending.trigger.isConnected && active === doc.body) searchInputRef.current?.focus();
  }, [limit]);
  if (!entries.length && !speakerFilter && !timeFilter) return null;
  const hasRecordedTimes = entries.some(({ startSecond }) => startSecond !== null);
  const hasCriteria = terms.length > 0 || Boolean(speakerFilter || timeFilter);
  const staleSpeaker = Boolean(speakerFilter) && !speakers.some(({ key }) => key === speakerFilter);
  const matches = hasCriteria ? entries.filter(({ indexed, speakerKey, startSecond }) =>
    (!speakerFilter || speakerFilter === speakerKey) && terms.every((term) => indexed.includes(term)) &&
    (!timeFilter || (startSecond !== null && (timeFilter.start === undefined || startSecond >= timeFilter.start) &&
      (timeFilter.end === undefined || startSecond <= timeFilter.end)))
  ) : [];
  const visible = matches.slice(0, limit);
  const hasVisibleTimes = visible.some(({ timestamp }) => Boolean(timestamp));
  const applyTimeFilter = () => {
    const from = timeDraft.from.trim();
    const to = timeDraft.to.trim();
    const start = from ? parseMeetingOffset(from) : undefined;
    const end = to ? parseMeetingOffset(to) : undefined;
    const invalidFrom = Boolean(from) && start === undefined;
    const invalidTo = Boolean(to) && end === undefined;

    if ((!from && !to) || (invalidFrom && invalidTo) ||
        (start !== undefined && end !== undefined && start > end)) {
      setTimeError('both');
      return;
    }

    if (invalidFrom || invalidTo) {
      setTimeError(invalidFrom ? 'from' : 'to');
      return;
    }
    setTimeFilter({ start, end });
    setTimeError(null);
    setIncludeTimes(false);
    setOpenedId(undefined);
    setLimit(ENTRY_LIMIT);
  };

  return (
    <section contentEditable={false} className='mx-4 mb-2 rounded-lg border border-border-primary p-3'
      aria-label={t('document.aiMeeting.transcriptSearch.title')} onKeyDown={(event) => event.stopPropagation()}>
      <label htmlFor={inputId} className='mb-1 block text-sm font-medium'>{t('document.aiMeeting.transcriptSearch.title')}</label>
      <div className='flex flex-wrap items-center gap-2'>
        <Input ref={searchInputRef} id={inputId} type='search' dir='auto' className='h-8 max-w-sm' value={query} maxLength={100}
          onChange={(event) => { setQuery(event.currentTarget.value); setLimit(ENTRY_LIMIT); setIncludeTimes(false); setOpenedId(undefined); }} />
        {(query || speakerFilter || timeFilter || timeDraft.from || timeDraft.to) && (
          <button type='button' className='min-h-8 rounded px-2 text-sm text-text-action focus-visible:outline focus-visible:outline-2'
            onClick={() => {
              setQuery('');
              setSpeakerFilter('');
              setTimeFilter(null);
              setTimeDraft(emptyTimeDraft);
              setTimeError(null);
              setLimit(ENTRY_LIMIT);
              setIncludeTimes(false);
              setOpenedId(undefined);
              searchInputRef.current?.focus();
            }}>{t('document.aiMeeting.transcriptSearch.resetSearch')}</button>
        )}
      </div>
      {(speakers.length > 1 || speakerFilter) && (
        <div className='mt-2 flex flex-wrap items-center gap-2 text-sm'>
          <label htmlFor={speakerInputId}>{t('document.aiMeeting.transcriptSearch.speakerFilter')}</label>
          <select id={speakerInputId} value={speakerFilter} dir='auto'
            className='h-8 min-w-0 max-w-full rounded border border-border-primary bg-transparent px-2'
            onChange={(event) => { setSpeakerFilter(event.currentTarget.value); setLimit(ENTRY_LIMIT); setIncludeTimes(false); setOpenedId(undefined); }}>
            <option value=''>{t('document.aiMeeting.transcriptSearch.allSpeakers')}</option>
            {staleSpeaker && <option value={speakerFilter} disabled>{t('document.aiMeeting.transcriptSearch.speakerUnavailable')}</option>}
            {speakers.map(({ key, name, occurrence }) => (
              <option key={key} value={key}>{name}{occurrence === null ? '' : ` (${occurrence.toLocaleString(locale)})`}</option>
            ))}
          </select>
        </div>
      )}
      {(hasRecordedTimes || timeFilter) && (
        <details className='mt-2 text-sm'>
          <summary className='cursor-pointer rounded text-text-action focus-visible:outline focus-visible:outline-2'>
            {t('document.aiMeeting.transcriptSearch.timeFilter')}
            {timeFilter && (
              timeFilter.start !== undefined && timeFilter.end !== undefined
                ? <bdi dir='ltr' className='ms-2'>{formatTimestamp(timeFilter.start)} – {formatTimestamp(timeFilter.end)}</bdi>
                : <span className='ms-2'>
                  {timeFilter.start !== undefined
                    ? t('document.aiMeeting.transcriptSearch.timeFrom')
                    : t('document.aiMeeting.transcriptSearch.timeTo')}{' '}
                  <bdi dir='ltr'>{formatTimestamp(timeFilter.start ?? timeFilter.end ?? 0)}</bdi>
                </span>
            )}
          </summary>
          <div className='mt-2 flex min-w-0 flex-wrap items-end gap-2'>
            {(['from', 'to'] as const).map((edge) => (
              <label key={edge} className='grid min-w-0 gap-1'>
                {edge === 'from'
                  ? t('document.aiMeeting.transcriptSearch.timeFrom')
                  : t('document.aiMeeting.transcriptSearch.timeTo')}
                <Input ref={edge === 'from' ? timeFromInputRef : undefined} dir='ltr' placeholder='00:00' maxLength={9}
                  className='h-8 max-w-28' value={timeDraft[edge]} aria-invalid={timeError === 'both' || timeError === edge || undefined}
                  aria-describedby={timeError === 'both' || timeError === edge ? timeErrorId : undefined}
                  enterKeyHint='done'
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' || event.defaultPrevented || event.nativeEvent.isComposing ||
                        event.keyCode === 229) return;
                    event.preventDefault();
                    applyTimeFilter();
                  }}
                  onChange={(event) => {
                    setTimeDraft((draft) => ({ ...draft, [edge]: event.target.value }));
                    setTimeError(null);
                  }} />
              </label>
            ))}
            <button type='button' className='min-h-8 rounded px-2 text-text-action focus-visible:outline focus-visible:outline-2'
              onClick={applyTimeFilter}>{t('document.aiMeeting.transcriptSearch.timeApply')}</button>
            {timeFilter && <button type='button' className='min-h-8 rounded px-2 text-text-action focus-visible:outline focus-visible:outline-2'
              onClick={() => {
                setTimeFilter(null);
                setTimeDraft(emptyTimeDraft);
                setTimeError(null);
                setIncludeTimes(false);
                setOpenedId(undefined);
                setLimit(ENTRY_LIMIT);
                (hasRecordedTimes ? timeFromInputRef : searchInputRef).current?.focus();
              }}>{t('document.aiMeeting.transcriptSearch.timeClear')}</button>}
            {timeError && <p id={timeErrorId} role='alert' className='basis-full text-text-error'>
              {t('document.aiMeeting.transcriptSearch.timeInvalid')}
            </p>}
          </div>
        </details>
      )}
      {hasCriteria && (
        matches.length ? (
          <>
            <p role='status' className='mt-2 text-sm text-text-secondary'>
              {t('document.aiMeeting.transcriptSearch.visibleCount', {
                shown: visible.length.toLocaleString(locale),
                total: matches.length.toLocaleString(locale),
              })}
            </p>
            <ul ref={resultsRef} className='mt-2 max-h-64 space-y-1 overflow-auto'>
              {visible.map(({ id, name, transcript, timestamp }, index) => (
                <li key={id} data-transcript-match-id={id} className='flex min-w-0 flex-wrap items-start gap-1 border-b border-border-primary'>
                  <button id={`${inputId}-result-${index}`} type='button' aria-current={openedId === id ? 'location' : undefined}
                    className='block min-w-0 flex-1 basis-44 rounded p-2 text-start text-sm hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2'
                    onClick={(event) => {
                      if (onJump(id, event.detail === 0 ? event.currentTarget : undefined)) setOpenedId(id);
                      else {
                        setOpenedId(undefined);
                        notify.error(t('document.aiMeeting.transcriptSearch.jumpUnavailable'));
                      }
                    }}>
                    <bdi className='font-medium'>{name}</bdi>
                    {openedId === id && <span className='ms-2 text-xs text-text-action'>{t('document.aiMeeting.transcriptSearch.openedSegment')}</span>}
                    {timestamp && <bdi className='ms-2 text-text-secondary' dir='ltr'>{timestamp}</bdi>}
                    <span dir='auto' className='line-clamp-3 break-words text-text-secondary'>{transcript}</span>
                  </button>
                  <button type='button' aria-describedby={`${inputId}-result-${index}`}
                    className='min-h-8 rounded px-2 text-xs text-text-action focus-visible:outline focus-visible:outline-2'
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(formatTranscriptResult(name, transcript, timestamp));
                        notify.success(t('document.aiMeeting.transcriptSearch.excerptCopied'));
                      } catch {
                        notify.error(t('document.aiMeeting.transcriptSearch.excerptCopyFailed'));
                      }
                    }}>
                    {t('document.aiMeeting.transcriptSearch.copyExcerpt')}
                  </button>
                </li>
              ))}
            </ul>
            <div className='mt-2 flex flex-wrap items-center gap-2'>
              {matches.length > limit && <button type='button' className='rounded p-1 text-text-action focus-visible:outline focus-visible:outline-2'
                onClick={(event) => {
                  const trigger = event.currentTarget;

                  const next = matches[limit];

                  if (next && trigger.ownerDocument.activeElement === trigger) {
                    nextMatchFocus.current = { index: limit, id: next.id, trigger };
                  }
                  setLimit((n) => n + ENTRY_LIMIT);
                }}>{t('document.aiMeeting.transcriptSearch.more')}</button>}
              {hasVisibleTimes && (
                <label className='inline-flex items-center gap-2 text-sm text-text-secondary'>
                  <input type='checkbox' checked={includeTimes} onChange={(event) => setIncludeTimes(event.currentTarget.checked)} />
                  {t('document.aiMeeting.transcriptSearch.includeTimes')}
                </label>
              )}
              <button type='button' className='rounded p-1 text-sm text-text-action focus-visible:outline focus-visible:outline-2'
                onClick={() => onDownloadVisible(visible.map(({ name, transcript, timestamp }) =>
                  formatTranscriptResult(name, transcript, includeTimes ? timestamp : undefined)
                ).join('\n') + '\n')}>
                {t('document.aiMeeting.transcriptSearch.downloadVisible')}
              </button>
            </div>
          </>
        ) : <p role='status' className='mt-2 text-sm text-text-secondary'>{t('document.aiMeeting.transcriptSearch.empty')}</p>
      )}
    </section>
  );
}
