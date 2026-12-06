import { useTranslation } from 'react-i18next';

import type { WriterOriginalSelection } from '@/components/chat/writer/context';

const previewLimit = 1800;

// Mark the contiguous changed region between identical beginning/end tokens.
function compareText(before: string, after: string) {
  const original = before.match(/\s+|\S+/gu) ?? [];
  const suggestion = after.match(/\s+|\S+/gu) ?? [];
  let start = 0;
  while (start < original.length && start < suggestion.length && original[start] === suggestion[start]) start += 1;
  let end = 0;
  while (end < original.length - start && end < suggestion.length - start &&
    original[original.length - 1 - end] === suggestion[suggestion.length - 1 - end]) end += 1;

  return [original, suggestion].map((tokens) => ({
    leading: tokens.slice(0, start).join(''),
    changed: tokens.slice(start, tokens.length - end).join(''),
    trailing: tokens.slice(tokens.length - end).join(''),
  }));
}

type ComparisonPane = ReturnType<typeof compareText>[number];

function PreviewText({ text, parts }: { text: string; parts?: ComparisonPane }) {
  return (
    <p dir='auto' className='mt-2 max-h-36 select-text overflow-auto whitespace-pre-wrap break-words text-start'>
      {parts ? <>{parts.leading}{parts.changed && (
        <mark className='rounded-sm border border-border-primary bg-fill-content-hover text-text-primary'>{parts.changed}</mark>
      )}{parts.trailing}</> : text}
    </p>
  );
}

export function WriterOriginalReview({ original, proposal }: {
  original?: WriterOriginalSelection;
  proposal?: string;
}) {
  const { t } = useTranslation();

  if (!original) return null;
  const hasProposal = Boolean(proposal?.trim());
  const originalTruncated = original.truncated || original.text.length > previewLimit;
  const proposalTruncated = Boolean(proposal && proposal.length > previewLimit);
  const before = original.text.slice(0, previewLimit);
  const after = proposal?.slice(0, previewLimit) ?? '';
  const parts = hasProposal && !originalTruncated && !proposalTruncated ? compareText(before, after) : [];

  return (
    <details className='w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground'>
      <summary className='cursor-pointer rounded font-medium focus-visible:outline focus-visible:outline-2'>
        {t(hasProposal ? 'chat.writer.compareProposal' : 'chat.writer.reviewOriginal')}
      </summary>
      <div className={hasProposal ? 'mt-2 grid min-w-0 gap-3 sm:grid-cols-2' : ''}>
        <div className='min-w-0'>
          {hasProposal && <h3 className='text-xs font-medium text-text-secondary'>{t('chat.writer.originalPreviewLabel')}</h3>}
          <PreviewText text={before} parts={parts[0]} />
          {originalTruncated && (
            <p className='mt-1 text-xs text-text-secondary'>{t('chat.writer.reviewOriginalTruncated')}</p>
          )}
        </div>
        {hasProposal && (
          <div className='min-w-0'>
            <h3 className='text-xs font-medium text-text-secondary'>{t('chat.writer.proposalPreviewLabel')}</h3>
            <PreviewText text={after} parts={parts[1]} />
            {proposalTruncated && (
              <p className='mt-1 text-xs text-text-secondary'>{t('chat.writer.proposalPreviewTruncated')}</p>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
