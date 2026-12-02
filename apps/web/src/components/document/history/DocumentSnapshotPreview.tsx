import { useTranslation } from 'react-i18next';

import { BlockType } from '@/application/types';
import { diffDocumentSnapshots, type SnapshotText } from './documentSnapshotText';

export function DocumentSnapshotPreview({ snapshot, older }: { snapshot: SnapshotText; older?: SnapshotText }) {
  const { t } = useTranslation();
  const diff = older ? diffDocumentSnapshots(older, snapshot) : undefined;
  const lines = diff ?? snapshot.lines.map((line) => ({ ...line, kind: 'same' as const }));
  return (
    <div className='appflowy-scroller h-full overflow-y-auto p-4 sm:p-8' data-testid='document-snapshot-preview'>
      <p className='mb-4 text-sm text-text-secondary'>{t('versionHistory.snapshotTextOnly')}</p>
      {(snapshot.limited || older?.limited) && <p role='status' className='mb-3 text-sm text-text-secondary'>{t('versionHistory.snapshotLimited')}</p>}
      {older && diff === null && <p role='status' className='mb-3 text-sm text-text-secondary'>{t('versionHistory.snapshotDiffUnavailable')}</p>}
      {lines.length === 0 && <p className='text-text-secondary'>{t('versionHistory.snapshotEmpty')}</p>}
      {lines.map((line, index) => (
        <div key={index} dir='auto' className={'min-h-6 whitespace-pre-wrap break-words ' +
          (line.kind === 'removed' ? 'text-text-error line-through' : '') +
          (line.type === BlockType.HeadingBlock ? ' text-lg font-semibold' : '')}>
          {line.kind !== 'same' && <span className='me-2 font-medium' aria-label={t(line.kind === 'added' ? 'versionHistory.snapshotAdded' : 'versionHistory.snapshotRemoved')}>{line.kind === 'added' ? '+' : '−'}</span>}
          {line.omitted ? <span data-testid='historical-external-block' className='text-sm text-text-secondary'>{t('versionHistory.snapshotExternalBlock')} ({line.type})</span> : line.text}
        </div>
      ))}
    </div>
  );
}
