import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { BlockType } from '@/application/types';
import {
  alignSnapshotDiff, diffDocumentSnapshots, type SnapshotComparisonCell,
  type SnapshotDiffLine, type SnapshotText,
} from './documentSnapshotText';

function SnapshotLineContent({ line }: { line: SnapshotDiffLine }) {
  const { t } = useTranslation();
  return <>
    {line.kind !== 'same' && <span className='me-2 font-medium'
      aria-label={t(line.kind === 'added' ? 'versionHistory.snapshotAdded' : 'versionHistory.snapshotRemoved')}>
      {line.kind === 'added' ? '+' : '−'}
    </span>}
    {line.omitted
      ? <span data-testid='historical-external-block' className='text-sm text-text-secondary'>
          {t('versionHistory.snapshotExternalBlock')} ({line.type})
        </span>
      : line.text}
  </>;
}

function lineStyle(line: SnapshotDiffLine) {
  return 'min-h-6 whitespace-pre-wrap break-words ' +
    (line.kind === 'removed' ? 'text-text-error line-through' : '') +
    (line.kind === 'added' ? ' font-medium' : '') +
    (line.type === BlockType.HeadingBlock ? ' text-lg font-semibold' : '');
}

function ComparisonCell({ cell }: { cell?: SnapshotComparisonCell }) {
  return <div className='flex min-w-0 items-start gap-2 border-b border-line-divider p-2'>
    {cell && <>
      <span className='shrink-0 select-none text-xs tabular-nums text-text-secondary' aria-hidden='true'>
        {cell.number}
      </span>
      <div dir='auto' className={'min-w-0 flex-1 ' + lineStyle(cell.line)}>
        <SnapshotLineContent line={cell.line} />
      </div>
    </>}
  </div>;
}

export function DocumentSnapshotPreview({ snapshot, older }: { snapshot: SnapshotText; older?: SnapshotText }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'unified' | 'split'>('unified');
  const [changesOnly, setChangesOnly] = useState(false);
  const diff = useMemo(() => older ? diffDocumentSnapshots(older, snapshot) : undefined, [older, snapshot]);
  const rows = useMemo(() => diff ? alignSnapshotDiff(diff) : [], [diff]);
  const counts = useMemo(() => ({
    added: diff?.filter((line) => line.kind === 'added').length ?? 0,
    removed: diff?.filter((line) => line.kind === 'removed').length ?? 0,
  }), [diff]);
  const visibleRows = changesOnly ? rows.filter((row) => row.changed) : rows;
  const lines = diff
    ? (changesOnly ? diff.filter((line) => line.kind !== 'same') : diff)
    : snapshot.lines.map((line) => ({ ...line, kind: 'same' as const }));
  const hasChanges = counts.added + counts.removed > 0;
  return (
    <div className='appflowy-scroller h-full overflow-y-auto p-4 sm:p-8' data-testid='document-snapshot-preview'>
      <p className='mb-4 text-sm text-text-secondary'>{t('versionHistory.snapshotTextOnly')}</p>
      {(snapshot.limited || older?.limited) && <p role='status' className='mb-3 text-sm text-text-secondary'>{t('versionHistory.snapshotLimited')}</p>}
      {older && diff === null && <p role='status' className='mb-3 text-sm text-text-secondary'>{t('versionHistory.snapshotDiffUnavailable')}</p>}
      {diff && <div className='mb-4 space-y-3 border-b border-line-divider pb-3'>
        <div className='flex flex-wrap items-center gap-2'>
          <div className='inline-flex rounded border border-line-divider p-1' role='group'
            aria-label={t('versionHistory.snapshotCompareLayout')}>
            {(['unified', 'split'] as const).map((value) => <button key={value} type='button'
              aria-pressed={mode === value} onClick={() => setMode(value)}
              className={'rounded px-3 py-1 text-sm ' + (mode === value ? 'bg-fill-content-hover text-text-primary font-medium' : 'text-text-secondary')}>
              {t(value === 'unified' ? 'versionHistory.snapshotUnified' : 'versionHistory.snapshotSplit')}
            </button>)}
          </div>
          <label className='flex items-center gap-2 text-sm text-text-secondary'>
            <input type='checkbox' checked={changesOnly} onChange={(event) => setChangesOnly(event.target.checked)} />
            {t('versionHistory.snapshotChangesOnly')}
          </label>
        </div>
        <div className='flex flex-wrap gap-3 text-sm' aria-live='polite'>
          <span>{t('versionHistory.snapshotAddedLines', { count: counts.added })}</span>
          <span>{t('versionHistory.snapshotRemovedLines', { count: counts.removed })}</span>
        </div>
        {!hasChanges && <p role='status' className='text-sm text-text-secondary'>{t('versionHistory.snapshotNoTextChanges')}</p>}
      </div>}
      {diff && mode === 'split' ? (
        <div className='overflow-x-auto' data-testid='snapshot-split-comparison'>
          <div className='min-w-[420px]'>
            <div className='grid grid-cols-2 border-b border-line-divider text-sm font-medium'>
              <div className='border-e border-line-divider p-2'>{t('versionHistory.snapshotOlderVersion')}</div>
              <div className='p-2'>{t('versionHistory.snapshotNewerVersion')}</div>
            </div>
            {visibleRows.map((row, index) => <div key={index} className={'grid grid-cols-2 ' + (row.changed ? 'bg-fill-content-hover' : '')}>
              <div className='min-w-0 border-e border-line-divider'><ComparisonCell cell={row.before} /></div>
              <ComparisonCell cell={row.after} />
            </div>)}
          </div>
        </div>
      ) : (
        <>
          {lines.length === 0 && !(diff && changesOnly) && <p className='text-text-secondary'>{t('versionHistory.snapshotEmpty')}</p>}
          {lines.map((line, index) => <div key={index} dir='auto'
            className={lineStyle(line) + (line.kind !== 'same' ? ' rounded bg-fill-content-hover px-1' : '')}>
            <SnapshotLineContent line={line} />
          </div>)}
        </>
      )}
    </div>
  );
}
