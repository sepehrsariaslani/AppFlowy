import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
import { draggable, dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { attachClosestEdge, extractClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useDatabaseContext,
  useDatabaseFields,
  useDatabaseView,
  useDatabaseViewOverlay,
  useReadOnly,
  useSharedRoot,
} from '@/application/database-yjs/context';
import {
  canMoveAdvancedFilter,
  moveAdvancedFilter,
  readAdvancedFilterStructure,
  type FilterMoveEntry,
} from '@/application/database-yjs/advanced-filter-move';
import { FilterType } from '@/application/database-yjs/database.type';
import { executeDatabaseOperations } from '@/application/database-yjs/history';
import { YjsDatabaseKey } from '@/application/types';
import { ReactComponent as DragIcon } from '@/assets/icons/drag.svg';
import { DropRowIndicator } from '@/components/database/components/drag-and-drop/DropRowIndicator';
import { Button } from '@/components/ui/button';

const FILTER_DRAG_TYPE = 'advanced-filter-entry';

type DropPlacement = 'edge' | 'inside';
type Edge = 'top' | 'bottom';
type DropVisual = { placement: DropPlacement; edge?: Edge } | null;

type AdvancedFilterEntryProps = {
  entry: FilterMoveEntry;
  instanceId: string;
  label: string;
  parentLabel: string;
  lastIndex: number;
  siblingCounts: ReadonlyMap<string, number>;
  targetGroups: FilterMoveEntry[];
  groupName: (group: FilterMoveEntry) => string;
  onMove: (entry: FilterMoveEntry, parentId: string, index: number) => void;
  onCanDrop: (sourceId: string, targetId: string) => boolean;
  onDrop: (sourceId: string, targetId: string, placement: DropPlacement, edge?: Edge) => void;
};

function AdvancedFilterEntry({
  entry,
  instanceId,
  label,
  parentLabel,
  lastIndex,
  siblingCounts,
  targetGroups,
  groupName,
  onMove,
  onCanDrop,
  onDrop,
}: AdvancedFilterEntryProps) {
  const { t } = useTranslation();
  const rowRef = useRef<HTMLDivElement>(null);
  const dragHandleRef = useRef<HTMLButtonElement>(null);
  const [dragging, setDragging] = useState(false);
  const [dropVisual, setDropVisual] = useState<DropVisual>(null);
  const isGroup = entry.kind !== FilterType.Data;
  const { id, kind, parentId } = entry;

  useEffect(() => {
    const element = rowRef.current;
    const dragHandle = dragHandleRef.current;

    if (!element || !dragHandle) return;

    const dragData = { type: FILTER_DRAG_TYPE, instanceId, id };

    return combine(
      draggable({
        element,
        dragHandle,
        getInitialData: () => dragData,
        onDragStart: () => setDragging(true),
        onDrop: () => setDragging(false),
      }),
      dropTargetForElements({
        element,
        canDrop: ({ source }) => {
          const sourceId = source.data.id;

          return (
            source.data.type === FILTER_DRAG_TYPE &&
            source.data.instanceId === instanceId &&
            typeof sourceId === 'string' &&
            sourceId !== id &&
            onCanDrop(sourceId, id)
          );
        },
        getData({ input, element: target }) {
          const rect = target.getBoundingClientRect();
          const relativeY = rect.height > 0 ? (input.clientY - rect.top) / rect.height : 0.5;
          const placement: DropPlacement = isGroup && relativeY >= 0.28 && relativeY <= 0.72 ? 'inside' : 'edge';

          return attachClosestEdge(
            { ...dragData, placement },
            {
              element: target,
              input,
              allowedEdges: ['top', 'bottom'],
            }
          );
        },
        onDrag({ self }) {
          const placement = self.data.placement;
          const edge = extractClosestEdge(self.data) as Edge | null;

          setDropVisual(placement === 'inside' ? { placement } : edge ? { placement: 'edge', edge } : null);
        },
        onDragLeave: () => setDropVisual(null),
        onDrop({ self, source }) {
          const sourceId = source.data.id;
          const placement = self.data.placement;
          const edge = extractClosestEdge(self.data) as Edge | null;

          setDropVisual(null);
          if (typeof sourceId === 'string' && (placement === 'inside' || edge)) {
            onDrop(sourceId, id, placement === 'inside' ? 'inside' : 'edge', edge ?? undefined);
          }
        },
      })
    );
  }, [id, instanceId, isGroup, onCanDrop, onDrop]);

  return (
    <div
      ref={rowRef}
      data-filter-id={id}
      data-filter-instance={instanceId}
      className={`relative flex flex-wrap items-center gap-1 rounded-md ${dragging ? 'opacity-50' : ''} ${
        dropVisual?.placement === 'inside' ? 'ring-1 ring-fill-theme-thick' : ''
      }`}
      style={{ paddingInlineStart: Math.min(entry.depth - 2, 5) * 8 }}
    >
      {dropVisual?.placement === 'edge' && <DropRowIndicator edge={dropVisual.edge ?? null} />}
      <Button
        ref={dragHandleRef}
        type='button'
        size='icon'
        variant='ghost'
        className='min-h-8 min-w-8 cursor-grab touch-none active:cursor-grabbing'
        aria-label={t('advancedFilterStructure.drag', { name: label })}
        title={t('advancedFilterStructure.drag', { name: label })}
      >
        <DragIcon aria-hidden='true' className='h-4 w-4' />
      </Button>
      <span className='min-w-16 flex-1 truncate text-sm' title={label}>
        {label}
      </span>
      <select
        className='max-w-32 rounded border border-border-primary bg-transparent px-1 py-0.5 text-sm'
        aria-label={t('advancedFilterStructure.destination', { name: label })}
        value={parentId ?? ''}
        onChange={(event) => {
          const target = event.currentTarget.value;

          if (target !== parentId) onMove(entry, target, siblingCounts.get(target) ?? 0);
        }}
      >
        {targetGroups.map((group) => (
          <option key={group.id} value={group.id}>
            {groupName(group)}
          </option>
        ))}
      </select>
      <Button
        type='button'
        size='sm'
        variant='ghost'
        disabled={entry.index === 0}
        onClick={() => parentId && onMove(entry, parentId, entry.index - 1)}
        aria-label={t('advancedFilterStructure.up', { name: label })}
      >
        ↑
      </Button>
      <Button
        type='button'
        size='sm'
        variant='ghost'
        disabled={entry.index === lastIndex}
        onClick={() => parentId && onMove(entry, parentId, entry.index + 1)}
        aria-label={t('advancedFilterStructure.down', { name: label })}
      >
        ↓
      </Button>
      <span className='sr-only'>{parentLabel}</span>
      <span className='sr-only'>{kind === FilterType.Data ? '' : t('advancedFilterStructure.dropIntoGroup')}</span>
    </div>
  );
}

export function AdvancedFilterStructure() {
  const { t } = useTranslation();
  const { canWrite, dataSource, isDashboardWidget } = useDatabaseContext();
  const readOnly = useReadOnly();
  const overlay = useDatabaseViewOverlay();
  const view = useDatabaseView();
  const fields = useDatabaseFields();
  const sharedRoot = useSharedRoot();
  const instanceId = useId();
  const [, setRevision] = useState(0);
  const [failed, setFailed] = useState(false);
  const blocked =
    readOnly || canWrite !== true || dataSource?.type === 'history' || isDashboardWidget || Boolean(overlay);

  useEffect(() => {
    if (!view || blocked) return;
    const onChange = () => setRevision((current) => current + 1);

    view.observeDeep(onChange);
    onChange();
    return () => view.unobserveDeep(onChange);
  }, [blocked, view]);

  const filters = view?.get(YjsDatabaseKey.filters);
  const entries = !blocked && filters ? readAdvancedFilterStructure(filters) : null;
  const byId = useMemo(() => new Map(entries?.map((entry) => [entry.id, entry]) ?? []), [entries]);
  const siblingCounts = useMemo(() => {
    const counts = new Map<string, number>();

    for (const { parentId } of entries ?? []) {
      if (parentId !== null) counts.set(parentId, (counts.get(parentId) ?? 0) + 1);
    }

    return counts;
  }, [entries]);

  const groupName = useCallback(
    (group: FilterMoveEntry) =>
      group.parentId === null
        ? t('advancedFilterStructure.root')
        : t('advancedFilterStructure.group', {
            number: (entries ?? [])
              .filter(({ kind }) => kind !== FilterType.Data)
              .findIndex(({ id }) => id === group.id),
            operator: t(group.kind === FilterType.Or ? 'grid.filter.or' : 'grid.filter.and'),
          }),
    [entries, t]
  );

  const commitMove = useCallback(
    (
      sourceId: string,
      targetParentId: string,
      targetIndex: number,
      expected?: Pick<FilterMoveEntry, 'parentId' | 'index'>
    ) => {
      if (blocked || !view || !sharedRoot || !filters) return false;
      const current = view.get(YjsDatabaseKey.filters);

      if (!current || current !== filters) {
        setFailed(true);
        return false;
      }

      const currentEntries = readAdvancedFilterStructure(current);
      const currentById = new Map(currentEntries?.map((entry) => [entry.id, entry]) ?? []);
      const source = currentById.get(sourceId);
      const target = currentById.get(targetParentId);
      const targetLength = currentEntries?.filter(({ parentId }) => parentId === targetParentId).length ?? 0;

      if (
        !source ||
        !target ||
        target.kind === FilterType.Data ||
        (expected && (source.parentId !== expected.parentId || source.index !== expected.index))
      ) {
        setFailed(true);
        return false;
      }

      let applied = false;

      executeDatabaseOperations(
        sharedRoot,
        [
          () => {
            applied = moveAdvancedFilter(current, {
              sourceId,
              expectedParentId: source.parentId ?? '',
              expectedIndex: source.index,
              targetParentId,
              targetIndex,
              expectedTargetLength: targetLength,
            });
          },
        ],
        'moveAdvancedFilter'
      );
      setFailed(!applied);
      return applied;
    },
    [blocked, filters, sharedRoot, view]
  );

  const onCanDrop = useCallback(
    (sourceId: string, targetId: string) => {
      const source = byId.get(sourceId);
      const target = byId.get(targetId);

      if (!source || !target) return false;
      const targetParent = target.parentId === null ? undefined : byId.get(target.parentId);
      const sameParent = Boolean(targetParent && canMoveAdvancedFilter(byId, source, targetParent));
      const intoGroup = target.kind !== FilterType.Data && canMoveAdvancedFilter(byId, source, target);

      return sameParent || intoGroup;
    },
    [byId]
  );

  const onDrop = useCallback(
    (sourceId: string, targetId: string, placement: DropPlacement, edge?: Edge) => {
      const currentEntries = filters ? readAdvancedFilterStructure(view?.get(YjsDatabaseKey.filters) ?? filters) : null;
      const currentById = new Map(currentEntries?.map((entry) => [entry.id, entry]) ?? []);
      const source = currentById.get(sourceId);
      const target = currentById.get(targetId);

      if (!source || !target) {
        setFailed(true);
        return;
      }

      if (placement === 'inside') {
        const targetLength = currentEntries?.filter(({ parentId }) => parentId === target.id).length ?? 0;

        if (target.kind === FilterType.Data || !canMoveAdvancedFilter(currentById, source, target)) {
          setFailed(true);
          return;
        }

        const targetIndex = targetLength - (source.parentId === target.id ? 1 : 0);

        if (source.parentId === target.id && source.index === targetIndex) {
          setFailed(false);
          return;
        }

        commitMove(sourceId, target.id, targetIndex);
        return;
      }

      if (!edge || target.parentId === null) {
        setFailed(true);
        return;
      }

      const parent = currentById.get(target.parentId);

      if (!parent || !canMoveAdvancedFilter(currentById, source, parent)) {
        setFailed(true);
        return;
      }

      let targetIndex = target.index + (edge === 'bottom' ? 1 : 0);

      if (source.parentId === target.parentId && source.index < targetIndex) targetIndex -= 1;
      if (source.parentId === target.parentId && source.index === targetIndex) {
        setFailed(false);
        return;
      }

      commitMove(sourceId, target.parentId, targetIndex);
    },
    [commitMove, filters, view]
  );

  const onMove = useCallback(
    (source: FilterMoveEntry, targetParentId: string, targetIndex: number) => {
      if (source.parentId === null) return;
      commitMove(source.id, targetParentId, targetIndex, { parentId: source.parentId, index: source.index });
    },
    [commitMove]
  );

  if (!entries || entries.length < 2) return null;
  const groups = entries.filter(({ kind }) => kind !== FilterType.Data);

  return (
    <details className='mx-2 mt-2 rounded-md border border-border-primary'>
      <summary className='cursor-pointer px-2 py-1 text-sm text-text-primary'>
        {t('advancedFilterStructure.title')}
      </summary>
      <div className='flex flex-col gap-1 px-2 pb-2'>
        {entries
          .filter(({ parentId }) => parentId !== null)
          .map((entry) => {
            const parentId = entry.parentId!;
            const fieldName = entry.fieldId ? fields.get(entry.fieldId)?.get(YjsDatabaseKey.name) : undefined;
            const label =
              entry.kind === FilterType.Data ? fieldName || t('advancedFilterStructure.unnamed') : groupName(entry);
            const targets = groups.filter((group) => group.id !== parentId && canMoveAdvancedFilter(byId, entry, group));

            return (
              <AdvancedFilterEntry
                key={entry.id}
                entry={entry}
                instanceId={instanceId}
                label={label}
                parentLabel={groupName(byId.get(parentId)!)}
                lastIndex={(siblingCounts.get(parentId) ?? 1) - 1}
                siblingCounts={siblingCounts}
                targetGroups={targets}
                groupName={groupName}
                onMove={onMove}
                onCanDrop={onCanDrop}
                onDrop={onDrop}
              />
            );
          })}
        {failed && (
          <p role='status' className='text-sm text-text-secondary'>
            {t('advancedFilterStructure.changed')}
          </p>
        )}
      </div>
    </details>
  );
}
