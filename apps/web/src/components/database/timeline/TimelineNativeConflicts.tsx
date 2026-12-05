import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { timelineLinkKey } from '@/application/database-yjs';

import type { DependencyGraph } from './scale/dependencies';

const PAGE_SIZE = 12;

type Props = {
  graph: DependencyGraph;
  conflictKeys: ReadonlySet<string>;
  rows: { rowId: string; title: string }[];
  onOpen?: (id: string) => void;
};

export function TimelineNativeConflicts({ graph, conflictKeys, rows, onOpen }: Props) {
  const { t, i18n } = useTranslation();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const pairs = useMemo(() => {
    const labels = new Map(rows.map((row) => [row.rowId, row.title]));
    const result: { key: string; from: string; to: string; fromLabel: string; toLabel: string }[] = [];

    graph.predecessors.forEach((before, to) => {
      if (!labels.has(to)) return;
      for (const from of before) {
        const key = timelineLinkKey(from, to);

        if (conflictKeys.has(key) && labels.has(from)) {
          result.push({ key, from, to, fromLabel: labels.get(from) ?? '', toLabel: labels.get(to) ?? '' });
        }
      }
    });

    return result;
  }, [conflictKeys, graph, rows]);

  if (!pairs.length) return null;
  const endpoint = (id: string, title: string) => {
    const label = title.trim() || t('nativeTaskDependencies.untitled');

    return onOpen ? (
      <button type='button'
        className='max-w-full truncate rounded px-1 text-start text-text-action hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2'
        onClick={() => onOpen(id)}
      >
        {label}
      </button>
    ) : <span className='max-w-full truncate'>{label}</span>;
  };

  return (
    <details className='mb-1 text-sm'>
      <summary className='cursor-pointer rounded text-text-error focus-visible:outline focus-visible:outline-2'>
        {t('nativeTaskDependencies.scheduleConflicts', { value: pairs.length.toLocaleString(i18n?.resolvedLanguage ?? i18n?.language) })}
      </summary>
      <ul className='mt-1 max-h-40 space-y-1 overflow-auto'>
        {pairs.slice(0, limit).map(({ key, from, to, fromLabel, toLabel }) => (
          <li className='flex flex-wrap items-center gap-x-1' key={key}>
            <span className='text-text-secondary'>{t('nativeTaskDependencies.conflictPredecessor')}</span>
            {endpoint(from, fromLabel)}
            <span className='text-text-secondary'>{t('nativeTaskDependencies.conflictSuccessor')}</span>
            {endpoint(to, toLabel)}
          </li>
        ))}
      </ul>
      {pairs.length > limit && (
        <button type='button' className='rounded px-1 text-text-action'
          onClick={() => setLimit((previous) => previous + PAGE_SIZE)}>
          {t('nativeTaskDependencies.moreConflicts')}
        </button>
      )}
    </details>
  );
}
