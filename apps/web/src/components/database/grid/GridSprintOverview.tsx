import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useDatabaseContext, type GridGrouping } from '@/application/database-yjs';
import { useNativeViewExtra } from '@/application/database-yjs/hooks/useNativeViewExtra';
import { countVisibleSprintRows, readNativeSprintPlan } from '@/application/database-yjs/native-sprint-plan';

export function GridSprintOverview({ grouping }: { grouping: GridGrouping }) {
  const { t, i18n } = useTranslation();
  const { dataSource, isDashboardWidget, isDocumentBlock, templateEditingRowId } = useDatabaseContext();
  const { rowOrders, visibleGroups, isGrouped, hydrating } = grouping;
  const enabled = !hydrating && Boolean(rowOrders?.length) && dataSource?.type !== 'history' &&
    !isDashboardWidget && !isDocumentBlock && !templateEditingRowId;
  const { scope, extra } = useNativeViewExtra(enabled);
  const plan = useMemo(() => readNativeSprintPlan(extra), [extra]);
  const counts = useMemo(() => {
    if (!plan || !enabled || !rowOrders) return null;

    // Search/filter membership comes from rowOrders. Visible groups further
    // constrain the view, but membership in several groups does not multiply it.
    const groupedIds = isGrouped ? new Set(visibleGroups.flatMap((group) => group.rows.map(({ id }) => id))) : undefined;
    return countVisibleSprintRows(
      plan,
      rowOrders.filter(({ id }) => !groupedIds || groupedIds.has(id)).map(({ id }) => id)
    );
  }, [enabled, isGrouped, plan, rowOrders, visibleGroups]);
  const locale = i18n?.resolvedLanguage ?? i18n?.language ?? 'en';
  const number = useMemo(() => new Intl.NumberFormat(locale), [locale]);

  if (!counts?.sprints.length) return null;

  return (
    <details key={scope} className='mx-2 mb-1 shrink-0 rounded border border-border-primary px-2 py-1 text-sm'>
      <summary className='cursor-pointer rounded font-medium focus-visible:outline focus-visible:outline-2'>
        {t('nativeSprint.overview')}
      </summary>
      <p className='mt-1 text-text-secondary'>{t('nativeSprint.visibleOnly')}</p>
      <ul className='mt-1 max-h-44 space-y-1 overflow-y-auto'>
        {counts.sprints.map(({ sprint, count }) => (
          <li key={sprint.id} className='flex flex-wrap items-center gap-x-2 gap-y-1'>
            <span className='max-w-full truncate'>{sprint.name}</span>
            <span className='text-text-secondary'>{t(`nativeSprint.phase.${sprint.phase}`)}</span>
            <span className='text-text-secondary'>{t('nativeSprint.taskCount', { value: number.format(count) })}</span>
          </li>
        ))}
        {counts.backlog > 0 && (
          <li className='flex flex-wrap gap-x-2 text-text-secondary'>
            <span>{t('nativeSprint.backlog')}</span>
            <span>{t('nativeSprint.taskCount', { value: number.format(counts.backlog) })}</span>
          </li>
        )}
      </ul>
    </details>
  );
}
