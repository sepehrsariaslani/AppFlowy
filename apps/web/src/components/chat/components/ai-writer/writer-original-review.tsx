import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { WriterOriginalSelection } from '@/components/chat/writer/context';

const previewLimit = 1800;

type ReviewChunk = { text: string; changed: boolean };
const maxCompareCells = 25_000;

function append(chunks: ReviewChunk[], text: string, changed: boolean) {
  if (!text) return;
  const previous = chunks.at(-1);
  if (previous?.changed === changed) previous.text += text;
  else chunks.push({ text, changed });
}

// Align exact word/space tokens only; preserve the literal text in both panes.
function compareText(before: string, after: string) {
  const original = before.match(/\s+|\S+/gu) ?? [];
  const suggestion = after.match(/\s+|\S+/gu) ?? [];
  let start = 0;
  while (start < original.length && start < suggestion.length && original[start] === suggestion[start]) start += 1;
  let end = 0;
  while (end < original.length - start && end < suggestion.length - start &&
    original[original.length - 1 - end] === suggestion[suggestion.length - 1 - end]) end += 1;

  const left = original.slice(start, original.length - end);
  const right = suggestion.slice(start, suggestion.length - end);
  const width = right.length + 1;
  if ((left.length + 1) * width > maxCompareCells) return null;
  const longest = new Uint16Array((left.length + 1) * width);

  for (let i = left.length - 1; i >= 0; i--) {
    for (let j = right.length - 1; j >= 0; j--) {
      const current = i * width + j;
      longest[current] = left[i] === right[j] ? 1 + longest[current + width + 1]
        : Math.max(longest[current + width], longest[current + 1]);
    }
  }

  const a: ReviewChunk[] = [];
  const b: ReviewChunk[] = [];
  const shared = (text: string) => { append(a, text, false); append(b, text, false); };
  shared(original.slice(0, start).join(''));
  let i = 0;
  let j = 0;
  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i] === right[j]) {
      shared(left[i]);
      i++;
      j++;
    } else if (i < left.length && (j >= right.length ||
      longest[(i + 1) * width + j] >= longest[i * width + j + 1])) {
      append(a, left[i++], true);
    } else {
      append(b, right[j++], true);
    }
  }
  shared(original.slice(original.length - end).join(''));
  return [a, b] as const;
}

function PreviewText({
  text, parts, compact = false, omittedLabel, emptyLabel, title, firstChangeLabel,
}: {
  text: string;
  parts?: ReviewChunk[];
  compact?: boolean;
  omittedLabel: string;
  emptyLabel: string;
  title?: string;
  firstChangeLabel: string;
}) {
  const headingId = useId();
  const firstMark = useRef<HTMLElement>(null);
  const firstChange = parts?.findIndex(({ changed }) => changed) ?? -1;

  return (
    <section aria-labelledby={title ? headingId : undefined} className='min-w-0'>
      {title && (
        <div className='flex flex-wrap items-center justify-between gap-x-2 gap-y-1'>
          <h3 id={headingId} className='text-xs font-medium text-text-secondary'>{title}</h3>
          {firstChange >= 0 && (
            <button type='button' onClick={() => firstMark.current?.focus()}
              className='min-h-7 rounded px-1 text-xs text-text-action focus-visible:outline focus-visible:outline-2'>
              {firstChangeLabel}
            </button>
          )}
        </div>
      )}
      <p dir='auto' className='mt-2 max-h-36 select-text overflow-auto whitespace-pre-wrap break-words text-start'>
        {compact && firstChange < 0 ? (
          <span className='text-text-secondary'>{emptyLabel}</span>
        ) : parts ? parts.map(({ text: part, changed }, index) => changed ? (
          <mark key={index} ref={index === firstChange ? firstMark : undefined}
            tabIndex={index === firstChange ? -1 : undefined}
            className='rounded-sm border border-border-primary bg-fill-content-hover text-text-primary focus:outline focus:outline-2'>
            {part}
          </mark>
        ) : compact ? <span key={index} className='text-text-secondary'>
          <span className='sr-only'>{omittedLabel}</span><span aria-hidden='true'> … </span>
        </span> : <span key={index}>{part}</span>) : text}
      </p>
    </section>
  );
}

export function WriterOriginalReview({ original, proposal }: {
  original?: WriterOriginalSelection;
  proposal?: string;
}) {
  const { t } = useTranslation();
  const [compactPair, setCompactPair] = useState<{ before: string; after: string }>();

  if (!original) return null;
  const hasProposal = Boolean(proposal?.trim());
  const originalTruncated = original.truncated || original.text.length > previewLimit;
  const proposalTruncated = Boolean(proposal && proposal.length > previewLimit);
  const before = original.text.slice(0, previewLimit);
  const after = proposal?.slice(0, previewLimit) ?? '';
  const canCompare = hasProposal && !originalTruncated && !proposalTruncated;
  const parts = canCompare ? compareText(before, after) : undefined;
  const hasChanges = Boolean(parts?.some((pane) => pane.some(({ changed }) => changed)));
  const compact = hasChanges && compactPair?.before === before && compactPair?.after === after;
  const previewMode = {
    compact,
    omittedLabel: t('chat.writer.unchangedExcerptHidden'),
    emptyLabel: t('chat.writer.noChangesOnThisSide'),
    firstChangeLabel: t('chat.writer.firstTextChange'),
  };

  return (
    <details className='w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground'>
      <summary className='cursor-pointer rounded font-medium focus-visible:outline focus-visible:outline-2'>
        {t(hasProposal ? 'chat.writer.compareProposal' : 'chat.writer.reviewOriginal')}
      </summary>
      {hasChanges && (
        <label className='mt-2 flex w-fit items-center gap-2 text-sm text-text-secondary'>
          <input type='checkbox' checked={compact}
            onChange={(event) => setCompactPair(event.currentTarget.checked ? { before, after } : undefined)} />
          {t('chat.writer.showChangesOnly')}
        </label>
      )}
      {parts && !hasChanges && (
        <div role='status' className='mt-2 text-xs text-text-secondary'>{t('chat.writer.noTextChanges')}</div>
      )}
      {canCompare && !parts && (
        <p className='mt-2 text-xs text-text-secondary'>{t('chat.writer.comparisonTooComplex')}</p>
      )}
      <div className={hasProposal ? 'mt-2 grid min-w-0 gap-3 sm:grid-cols-2' : ''}>
        <div className='min-w-0'>
          <PreviewText text={before} parts={parts?.[0]}
            title={hasProposal ? t('chat.writer.originalPreviewLabel') : undefined} {...previewMode} />
          {originalTruncated && (
            <p className='mt-1 text-xs text-text-secondary'>{t('chat.writer.reviewOriginalTruncated')}</p>
          )}
        </div>
        {hasProposal && (
          <div className='min-w-0'>
            <PreviewText text={after} parts={parts?.[1]}
              title={t('chat.writer.proposalPreviewLabel')} {...previewMode} />
            {proposalTruncated && (
              <p className='mt-1 text-xs text-text-secondary'>{t('chat.writer.proposalPreviewTruncated')}</p>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
