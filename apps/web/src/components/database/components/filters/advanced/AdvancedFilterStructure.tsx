import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useDatabaseContext, useDatabaseFields, useDatabaseView, useDatabaseViewOverlay, useReadOnly, useSharedRoot }
  from '@/application/database-yjs/context';
import {
  canMoveAdvancedFilter,
  moveAdvancedFilter,
  readAdvancedFilterStructure,
  type FilterMoveEntry,
} from '@/application/database-yjs/advanced-filter-move';
import { FilterType } from '@/application/database-yjs/database.type';
import { executeDatabaseOperations } from '@/application/database-yjs/history';
import { YjsDatabaseKey } from '@/application/types';
import { Button } from '@/components/ui/button';

export function AdvancedFilterStructure() {
  const { t } = useTranslation();
  const { canWrite, dataSource, isDashboardWidget } = useDatabaseContext();
  const readOnly = useReadOnly();
  const overlay = useDatabaseViewOverlay();
  const view = useDatabaseView();
  const fields = useDatabaseFields();
  const sharedRoot = useSharedRoot();
  const [revision, setRevision] = useState(0);
  const [failed, setFailed] = useState(false);
  const blocked = readOnly || canWrite !== true || dataSource?.type === 'history' || isDashboardWidget || Boolean(overlay);

  useEffect(() => {
    if (!view || blocked) return;
    const onChange = () => setRevision((current) => current + 1);

    // Observe replacement of the filters array as well as nested changes.
    view.observeDeep(onChange);
    onChange();
    return () => view.unobserveDeep(onChange);
  }, [blocked, view]);

  const filters = view?.get(YjsDatabaseKey.filters);
  // Re-read the authoritative tree on each observed change, including an in-place Yjs update.
  void revision;
  const entries = !blocked && filters ? readAdvancedFilterStructure(filters) : null;

  if (!entries || entries.length < 2) return null;
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const groups = entries.filter(({ kind }) => kind !== FilterType.Data);
  const siblingCounts = new Map<string, number>();

  for (const { parentId } of entries) {
    if (parentId !== null) siblingCounts.set(parentId, (siblingCounts.get(parentId) ?? 0) + 1);
  }

  const groupName = (group: FilterMoveEntry) => group.parentId === null
    ? t('advancedFilterStructure.root')
    : t('advancedFilterStructure.group', {
        number: groups.indexOf(group),
        operator: t(group.kind === FilterType.Or ? 'grid.filter.or' : 'grid.filter.and'),
      });
  const move = (source: FilterMoveEntry, targetParentId: string, targetIndex: number) => {
    if (blocked || source.parentId === null || !view || !sharedRoot) return;
    // Use the currently attached array, not a captured reference from a render.
    const current = view.get(YjsDatabaseKey.filters);

    if (!current || current !== filters) {
      setFailed(true);
      return;
    }
    const expectedParentId = source.parentId;
    let applied = false;

    executeDatabaseOperations(sharedRoot, [() => {
      applied = moveAdvancedFilter(current, {
        sourceId: source.id,
        expectedParentId,
        expectedIndex: source.index,
        targetParentId,
        targetIndex,
        expectedTargetLength: siblingCounts.get(targetParentId) ?? 0,
      });
    }], 'moveAdvancedFilter');
    setFailed(!applied);
  };

  return (
    <details className='mx-2 mt-2 rounded-md border border-border-primary'>
      <summary className='cursor-pointer px-2 py-1 text-sm text-text-primary'>
        {t('advancedFilterStructure.title')}
      </summary>
      <div className='flex flex-col gap-1 px-2 pb-2'>
        {entries.filter(({ parentId }) => parentId !== null).map((entry) => {
          const { parentId } = entry;

          if (parentId === null) return null;
          const fieldName = entry.fieldId ? fields.get(entry.fieldId)?.get(YjsDatabaseKey.name) : undefined;
          const label = entry.kind === FilterType.Data
            ? fieldName || t('advancedFilterStructure.unnamed')
            : groupName(entry);
          const lastIndex = (siblingCounts.get(parentId) ?? 1) - 1;
          const targets = groups.filter((group) => canMoveAdvancedFilter(byId, entry, group));

          return (
            <div
              key={entry.id}
              className='flex flex-wrap items-center gap-1'
              style={{ paddingInlineStart: Math.min(entry.depth - 2, 5) * 8 }}
            >
              <span className='min-w-16 flex-1 truncate text-sm' title={label}>{label}</span>
              <select
                className='max-w-32 rounded border border-border-primary bg-transparent px-1 py-0.5 text-sm'
                aria-label={t('advancedFilterStructure.destination', { name: label })}
                value={parentId}
                onChange={(event) => {
                  const target = event.currentTarget.value;

                  if (target !== parentId) move(entry, target, siblingCounts.get(target) ?? 0);
                }}
              >
                {targets.map((group) => <option key={group.id} value={group.id}>{groupName(group)}</option>)}
              </select>
              <Button type='button' size='sm' variant='ghost' disabled={entry.index === 0}
                onClick={() => move(entry, parentId, entry.index - 1)}
                aria-label={t('advancedFilterStructure.up', { name: label })}>↑</Button>
              <Button type='button' size='sm' variant='ghost' disabled={entry.index === lastIndex}
                onClick={() => move(entry, parentId, entry.index + 1)}
                aria-label={t('advancedFilterStructure.down', { name: label })}>↓</Button>
            </div>
          );
        })}
        {failed && <p role='status' className='text-sm text-text-secondary'>{t('advancedFilterStructure.changed')}</p>}
      </div>
    </details>
  );
}
