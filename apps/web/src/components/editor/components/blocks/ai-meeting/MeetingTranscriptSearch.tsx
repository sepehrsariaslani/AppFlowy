import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Element, type Node } from 'slate';

import { normalizeDatabaseSearchText } from '@/application/database-yjs/search-normalization';
import { CustomEditor } from '@/application/slate-yjs/command';
import { BlockType } from '@/application/types';
import { Input } from '@/components/ui/input';

import { formatTimestamp, stripTranscriptReferences } from './ai-meeting.utils';

const ENTRY_LIMIT = 20;

export function MeetingTranscriptSearch({ node, resolveSpeakerName, onJump }: {
  node: Node;
  resolveSpeakerName: (id?: string) => string;
  onJump: (id: string) => void;
}) {
  const { t } = useTranslation();
  const inputId = useId();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(ENTRY_LIMIT);
  const terms = normalizeDatabaseSearchText(query).split(/\s+/).filter(Boolean);
  const entries = useMemo(() => {
    if (!Element.isElement(node)) return [];
    return node.children.flatMap((child) => {
      if (!Element.isElement(child) || child.type !== BlockType.AIMeetingSpeakerBlock ||
          typeof child.blockId !== 'string' || !child.blockId) return [];
      const data = child.data as Record<string, unknown> | undefined;
      const rawSpeaker = data?.speaker_id ?? data?.speakerId;
      const name = resolveSpeakerName(typeof rawSpeaker === 'string' ? rawSpeaker : undefined);
      const transcript = stripTranscriptReferences(
        child.children.map((block) => CustomEditor.getBlockTextContent(block).trim()).filter(Boolean).join(' ')
      ).trim();
      if (!transcript) return [];
      return [{ id: child.blockId, name, transcript, indexed: normalizeDatabaseSearchText(`${name} ${transcript}`),
        timestamp: typeof data?.timestamp === 'number' ? formatTimestamp(data.timestamp) : '' }];
    });
  }, [node, resolveSpeakerName]);
  if (!entries.length) return null;
  const matches = terms.length ? entries.filter(({ indexed }) => terms.every((term) => indexed.includes(term))) : [];

  return (
    <section contentEditable={false} className='mx-4 mb-2 rounded-lg border border-border-primary p-3'
      aria-label={t('document.aiMeeting.transcriptSearch.title')} onKeyDown={(event) => event.stopPropagation()}>
      <label htmlFor={inputId} className='mb-1 block text-sm font-medium'>{t('document.aiMeeting.transcriptSearch.title')}</label>
      <Input id={inputId} type='search' dir='auto' className='h-8 max-w-sm' value={query} maxLength={100}
        onChange={(event) => { setQuery(event.currentTarget.value); setLimit(ENTRY_LIMIT); }} />
      {terms.length > 0 && (
        matches.length ? (
          <>
            <ul className='mt-2 max-h-64 space-y-1 overflow-auto'>
              {matches.slice(0, limit).map(({ id, name, transcript, timestamp }) => (
                <li key={id}>
                  <button type='button' className='block w-full rounded p-2 text-start text-sm hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2'
                    onClick={() => onJump(id)}>
                    <bdi className='font-medium'>{name}</bdi>
                    {timestamp && <bdi className='ms-2 text-text-secondary' dir='ltr'>{timestamp}</bdi>}
                    <span dir='auto' className='line-clamp-3 break-words text-text-secondary'>{transcript}</span>
                  </button>
                </li>
              ))}
            </ul>
            {matches.length > limit && <button type='button' className='mt-1 p-1 text-text-action'
              onClick={() => setLimit((n) => n + ENTRY_LIMIT)}>{t('document.aiMeeting.transcriptSearch.more')}</button>}
          </>
        ) : <p role='status' className='mt-2 text-sm text-text-secondary'>{t('document.aiMeeting.transcriptSearch.empty')}</p>
      )}
    </section>
  );
}
