import { useTranslation } from 'react-i18next';

import type { WriterOriginalSelection } from '@/components/chat/writer/context';

export function WriterOriginalReview({ original }: { original?: WriterOriginalSelection }) {
  const { t } = useTranslation();

  if (!original) return null;

  return (
    <details className='w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground'>
      <summary className='cursor-pointer rounded font-medium focus-visible:outline focus-visible:outline-2'>
        {t('chat.writer.reviewOriginal')}
      </summary>
      <p dir='auto' className='mt-2 max-h-36 select-text overflow-auto whitespace-pre-wrap break-words text-start'>
        {original.text}
      </p>
      {original.truncated && (
        <p className='mt-1 text-xs text-text-secondary'>{t('chat.writer.reviewOriginalTruncated')}</p>
      )}
    </details>
  );
}
