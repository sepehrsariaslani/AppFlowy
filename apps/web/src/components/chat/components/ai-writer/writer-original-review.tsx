import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import type { WriterOriginalSelection } from '@/components/chat/writer/context';
import { toIntlLocale } from '@/i18n/intl-locale';
import { copyTextToClipboard } from '@/utils/copy';

const previewLimit = 1800;

function truncatePreview(text: string, truncated: boolean) {
  const clipped = text.slice(0, previewLimit);

  // The earlier selection capture can already have cut a surrogate pair.
  if (!truncated) return clipped;
  const last = clipped.charCodeAt(clipped.length - 1);

  return last >= 0xd800 && last <= 0xdbff ? clipped.slice(0, -1) : clipped;
}

type ReviewChunk = { text: string; changed: boolean };
type AlignedChunk = { before: string; after: string; changed: boolean };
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
  const aligned: AlignedChunk[] = [];
  const appendAligned = (before: string, after: string, changed: boolean) => {
    if (!before && !after) return;
    const previous = aligned.at(-1);

    if (previous?.changed === changed) {
      previous.before += before;
      previous.after += after;
    } else {
      aligned.push({ before, after, changed });
    }
  };
  const shared = (text: string) => {
    append(a, text, false);
    append(b, text, false);
    appendAligned(text, text, false);
  };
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
      const text = left[i++];
      append(a, text, true);
      appendAligned(text, '', true);
    } else {
      const text = right[j++];
      append(b, text, true);
      appendAligned('', text, true);
    }
  }
  shared(original.slice(original.length - end).join(''));
  return { panes: [a, b] as const, aligned };
}

function PreviewText({
  text, parts, compact = false, omittedLabel, emptyLabel, title, firstChangeLabel,
  previousChangeLabel, nextChangeLabel, comparison,
}: {
  text: string;
  parts?: ReviewChunk[];
  compact?: boolean;
  omittedLabel: string;
  emptyLabel: string;
  title?: string;
  firstChangeLabel: string;
  previousChangeLabel: string;
  nextChangeLabel: string;
  comparison?: readonly [ReviewChunk[], ReviewChunk[]];
}) {
  const headingId = useId();
  const marks = useRef(new Map<number, HTMLElement>());
  const [cursor, setCursor] = useState<{ pane: string; comparison: typeof comparison; index: number }>();
  const changeIndices = parts?.flatMap(({ changed }, index) => changed ? [index] : []) ?? [];
  const firstChange = changeIndices[0] ?? -1;
  const active = cursor && cursor.pane === text && cursor.comparison === comparison ? cursor.index : -1;
  const focusChange = (index: number) => {
    const partIndex = changeIndices[index];
    const mark = partIndex === undefined ? undefined : marks.current.get(partIndex);

    if (!mark) return;
    setCursor({ pane: text, comparison, index });
    mark.focus();
  };

  return (
    <section aria-labelledby={title ? headingId : undefined} className='min-w-0'>
      {title && (
        <div className='flex flex-wrap items-center justify-between gap-x-2 gap-y-1'>
          <h3 id={headingId} className='text-xs font-medium text-text-secondary'>{title}</h3>
          {firstChange >= 0 && (
            <div className='flex flex-wrap gap-1'>
              <button type='button' onClick={() => focusChange(0)}
                className='min-h-7 rounded px-1 text-xs text-text-action focus-visible:outline focus-visible:outline-2'>
                {firstChangeLabel}
              </button>
              {changeIndices.length > 1 && (
                <>
                  <button type='button' disabled={active <= 0} onClick={() => focusChange(active - 1)}
                    className='min-h-7 rounded px-1 text-xs text-text-action focus-visible:outline focus-visible:outline-2 disabled:opacity-50'>
                    {previousChangeLabel}
                  </button>
                  <button type='button' disabled={active >= changeIndices.length - 1}
                    onClick={() => focusChange(active + 1)}
                    className='min-h-7 rounded px-1 text-xs text-text-action focus-visible:outline focus-visible:outline-2 disabled:opacity-50'>
                    {nextChangeLabel}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
      <p dir='auto' className='mt-2 max-h-36 select-text overflow-auto whitespace-pre-wrap break-words text-start'>
        {compact && firstChange < 0 ? (
          <span className='text-text-secondary'>{emptyLabel}</span>
        ) : parts ? parts.map(({ text: part, changed }, index) => changed ? (
          <mark key={index} ref={(mark) => {
            if (mark) marks.current.set(index, mark);
            else marks.current.delete(index);
          }} tabIndex={-1}
            onKeyDown={(event) => {
              if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
              const offset = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
              const target = changeIndices.indexOf(index) + offset;

              if (!offset || target < 0 || target >= changeIndices.length) return;
              event.preventDefault();
              event.stopPropagation();
              focusChange(target);
            }}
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

function ChangeExcerpt({ text }: { text: string }) {
  const { t } = useTranslation();

  if (!text) return <bdi>{t('chat.writer.noTextOnThisSide')}</bdi>;
  if (text.trim()) return <bdi className='whitespace-pre-wrap'>{text}</bdi>;
  const units = text.match(/\r\n|./gsu) ?? [];
  const visible = units.map((unit) => unit === ' ' ? '␠' : unit === '\t' ? '⇥'
    : unit === '\r\n' || /[\r\n\u2028\u2029]/u.test(unit) ? '↵' : '␣').join('');

  return <bdi dir='ltr' className='whitespace-pre-wrap break-all'>
    <span className='sr-only'>{t('chat.writer.whitespaceOnlyChange', {
      count: units.length,
      spaces: units.filter((unit) => unit === ' ').length,
      tabs: units.filter((unit) => unit === '\t').length,
      lines: units.filter((unit) => unit === '\r\n' || /[\r\n\u2028\u2029]/u.test(unit)).length,
    })}</span>
    <span aria-hidden='true'>{visible}</span>
  </bdi>;
}

function SelectedChangesPreview({ chunks }: { chunks: readonly AlignedChunk[] }) {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(toIntlLocale(i18n?.resolvedLanguage ?? i18n?.language ?? 'en'));
  const [selection, setSelection] = useState<{ chunks: typeof chunks; indices: Set<number> }>();
  const current = selection?.chunks === chunks ? selection.indices : undefined;
  const changes = chunks.flatMap((chunk, index) => chunk.changed ? [{ chunk, index }] : []);
  const preview = chunks.map((chunk, index) => current?.has(index) ? chunk.after : chunk.before).join('');
  const copying = useRef(false);
  const copyScope = useRef(0);
  useLayoutEffect(() => () => {
    copyScope.current += 1;
  }, [chunks, current]);
  const [copyPending, setCopyPending] = useState(false);
  const canCopy = Boolean(current?.size && preview);
  const copyPreview = async () => {
    if (!canCopy || copying.current) return;
    copying.current = true;
    const scope = copyScope.current;

    setCopyPending(true);
    try {
      await copyTextToClipboard(preview);
      if (scope === copyScope.current) toast.success(t('chat.writer.selectedChangesCopied'));
    } catch {
      if (scope === copyScope.current) toast.error(t('chat.writer.selectedChangesCopyFailed'));
    } finally {
      copying.current = false;
      setCopyPending(false);
    }
  };

  return (
    <details className='mt-3 rounded border border-border-primary p-2 text-sm'>
      <summary className='cursor-pointer rounded font-medium focus-visible:outline focus-visible:outline-2'>
        {t('chat.writer.selectChangesPreview')}
      </summary>
      <div className='mt-2 text-xs text-text-secondary'>{t('chat.writer.selectChangesPreviewHint')}</div>
      <div className='mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1'>
        <span role='status' className='text-xs text-text-secondary tabular-nums'>
          {t('chat.writer.selectedChangesCount', {
            selected: number.format(current?.size ?? 0),
            total: number.format(changes.length),
          })}
        </span>
        <div className='flex flex-wrap gap-1'>
          <button type='button' aria-disabled={current?.size === changes.length}
            className='min-h-8 rounded px-2 text-sm text-text-action focus-visible:outline focus-visible:outline-2 aria-disabled:opacity-50'
            onClick={() => {
              if (current?.size === changes.length) return;
              setSelection({ chunks, indices: new Set(changes.map(({ index }) => index)) });
            }}>
            {t('chat.writer.selectAllChanges')}
          </button>
          <button type='button' aria-disabled={!current?.size}
            className='min-h-8 rounded px-2 text-sm text-text-action focus-visible:outline focus-visible:outline-2 aria-disabled:opacity-50'
            onClick={() => {
              if (current?.size) setSelection(undefined);
            }}>
            {t('chat.writer.clearSelectedChanges')}
          </button>
        </div>
      </div>
      <fieldset className='mt-2 max-h-48 space-y-2 overflow-auto'>
        <legend className='sr-only'>{t('chat.writer.selectChangesPreview')}</legend>
        {changes.map(({ chunk, index }, i) => (
          <label key={index} className='flex min-w-0 items-start gap-2'>
            <input type='checkbox' className='mt-1 shrink-0' checked={current?.has(index) ?? false}
              onChange={(event) => {
                const checked = event.currentTarget.checked;
                setSelection((previous) => {
                  const indices = new Set(previous?.chunks === chunks ? previous.indices : undefined);

                  if (checked) indices.add(index);
                  else indices.delete(index);
                  return { chunks, indices };
                });
              }} />
            <span className='min-w-0 break-words'>
              <span className='block font-medium'>{t('chat.writer.selectChangeLabel', { number: i + 1 })}</span>
              <span className='block text-xs text-text-secondary'>
                {t('chat.writer.originalPreviewLabel')}: <ChangeExcerpt text={chunk.before} />
              </span>
              <span className='block text-xs text-text-secondary'>
                {t('chat.writer.proposalPreviewLabel')}: <ChangeExcerpt text={chunk.after} />
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <output aria-label={t('chat.writer.selectedChangesResult')} aria-live='off' dir='auto'
        className='mt-3 block max-h-36 overflow-auto rounded border border-border-primary p-2 text-start'>
        <span className='whitespace-pre-wrap break-words'>{preview || t('chat.writer.noTextOnThisSide')}</span>
      </output>
      <button type='button' disabled={!canCopy || copyPending} onClick={() => void copyPreview()}
        className='mt-2 min-h-8 rounded px-2 text-sm text-text-action focus-visible:outline focus-visible:outline-2 disabled:opacity-50'>
        {t('chat.writer.copySelectedChangesResult')}
      </button>
    </details>
  );
}

export function WriterOriginalReview({ original, proposal }: {
  original?: WriterOriginalSelection;
  proposal?: string;
}) {
  const { t } = useTranslation();
  const [compactComparison, setCompactComparison] = useState<ReturnType<typeof compareText>>();

  const hasProposal = Boolean(proposal?.trim());
  const originalTruncated = Boolean(original?.truncated || (original?.text.length ?? 0) > previewLimit);
  const proposalTruncated = Boolean(proposal && proposal.length > previewLimit);
  const before = truncatePreview(original?.text ?? '', originalTruncated);
  const after = truncatePreview(proposal ?? '', proposalTruncated);
  const canCompare = Boolean(original && hasProposal && !originalTruncated && !proposalTruncated);
  const comparison = useMemo(() => canCompare ? compareText(before, after) : undefined, [canCompare, before, after]);
  const parts = comparison?.panes;

  if (!original) return null;
  const hasChanges = Boolean(parts?.some((pane) => pane.some(({ changed }) => changed)));
  const compact = hasChanges && Boolean(comparison && compactComparison === comparison);
  const previewMode = {
    compact,
    omittedLabel: t('chat.writer.unchangedExcerptHidden'),
    emptyLabel: t('chat.writer.noChangesOnThisSide'),
    firstChangeLabel: t('chat.writer.firstTextChange'),
    previousChangeLabel: t('chat.writer.previousTextChange'),
    nextChangeLabel: t('chat.writer.nextTextChange'),
    comparison: parts ?? undefined,
  };

  return (
    <details className='w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground'>
      <summary className='cursor-pointer rounded font-medium focus-visible:outline focus-visible:outline-2'>
        {t(hasProposal ? 'chat.writer.compareProposal' : 'chat.writer.reviewOriginal')}
      </summary>
      {hasChanges && (
        <label className='mt-2 flex w-fit items-center gap-2 text-sm text-text-secondary'>
          <input type='checkbox' checked={compact}
            onChange={(event) => setCompactComparison(event.currentTarget.checked ? comparison : undefined)} />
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
      {comparison && hasChanges && <SelectedChangesPreview chunks={comparison.aligned} />}
    </details>
  );
}
