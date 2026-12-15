import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FieldType, useCellSelector, useDatabaseContext, useFieldSelector, useIsRowLoaded, usePrimaryFieldId, useReadOnly } from '@/application/database-yjs';
import { useUpdateCellDispatch } from '@/application/database-yjs/dispatch/cell';
import { useNativeViewExtra } from '@/application/database-yjs/hooks/useNativeViewExtra';
import { readNativeTaskDependencies, visibleTaskDependencies } from '@/application/database-yjs/native-task-dependencies';
import { readNativeSprintPlan, readSprintCheckbox, sprintDay, visibleRowSprint, type VisibleRowSprint } from '@/application/database-yjs/native-sprint-plan';
import { readNativeSubItems } from '@/application/database-yjs/native-sub-items';
import { usePublishedRowOrders } from '@/application/database-yjs/row-orders-store';
import { YjsDatabaseKey } from '@/application/types';

const PAGE_SIZE = 20;

function DependencyLink({ rowId, onOpen }: { rowId: string; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const fieldId = usePrimaryFieldId();
  const loaded = useIsRowLoaded(rowId);
  const cell = useCellSelector({ rowId, fieldId: fieldId ?? '' });
  const title = typeof cell?.data === 'string' ? cell.data.trim() : '';

  return (
    <button
      type='button'
      className='max-w-full truncate rounded border border-border-primary px-2 py-1 text-start text-sm hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2'
      onClick={() => onOpen(rowId)}
    >
      {title || t(loaded ? 'nativeTaskDependencies.untitled' : 'nativeTaskDependencies.loading')}
    </button>
  );
}

function Links({ label, rowIds, onOpen }: { label: string; rowIds: string[]; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const moreButton = useRef<HTMLButtonElement>(null);
  const collapseTrigger = useRef<HTMLButtonElement | null>(null);
  const nextFocus = useRef<{ id: string; index: number } | null>(null);

  useLayoutEffect(() => {
    const trigger = collapseTrigger.current;

    collapseTrigger.current = null;
    if (!trigger || trigger.isConnected || trigger.ownerDocument.activeElement !== trigger.ownerDocument.body) return;
    moreButton.current?.focus();
  }, [limit]);

  useLayoutEffect(() => {
    const target = nextFocus.current;

    nextFocus.current = null;
    if (!target || rowIds[target.index] !== target.id) return;
    list.current?.children[target.index]?.querySelector('button')?.focus();
  }, [limit, rowIds]);

  if (!rowIds.length) return null;
  return (
    <div className='flex flex-col gap-1'>
      <h4 className='text-sm font-medium text-text-secondary'>{label}</h4>
      <ul id={listId} ref={list} className='flex flex-wrap gap-1'>
        {rowIds.slice(0, limit).map((id) => <li key={id} className='max-w-full'><DependencyLink rowId={id} onOpen={onOpen} /></li>)}
      </ul>
      {rowIds.length > limit && (
        <button type='button' ref={moreButton} aria-controls={listId} className='self-start rounded px-2 py-1 text-sm text-text-action'
          onClick={(event) => {
            if (event.currentTarget === event.currentTarget.ownerDocument.activeElement) {
              nextFocus.current = { id: rowIds[limit], index: limit };
            }
            setLimit((previous) => previous + PAGE_SIZE);
          }}>
          {t('nativeTaskDependencies.more')}
        </button>
      )}
      {limit > PAGE_SIZE && rowIds.length > PAGE_SIZE && (
        <button type='button' aria-controls={listId} className='self-start rounded px-2 py-1 text-sm text-text-action'
          onClick={(event) => {
            if (event.currentTarget === event.currentTarget.ownerDocument.activeElement) {
              collapseTrigger.current = event.currentTarget;
            }
            setLimit(PAGE_SIZE);
          }}>
          {t('nativeTaskDependencies.fewerLinks')}
        </button>
      )}
    </div>
  );
}

function LiveSprintStatus({ rowId, fieldId }: { rowId: string; fieldId: string }) {
  const { t } = useTranslation();
  const { field } = useFieldSelector(fieldId);
  const loaded = useIsRowLoaded(rowId);
  const cell = useCellSelector({ rowId, fieldId });
  const done = loaded && Number(field?.get(YjsDatabaseKey.type)) === FieldType.Checkbox
    ? readSprintCheckbox(cell?.data)
    : undefined;

  const readOnly = useReadOnly();
  const update = useUpdateCellDispatch(rowId, fieldId);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const allowed = useRef(false);
  const pending = useRef(false);

  useLayoutEffect(() => {
    allowed.current = !readOnly && done !== undefined;
    return () => { allowed.current = false; };
  }, [done, readOnly]);
  useLayoutEffect(() => {
    return () => { pending.current = false; };
  }, []);

  if (done === undefined) return null;
  const label = t(done ? 'nativeSprint.completed' : 'nativeSprint.unfinished');

  if (readOnly) return <span className='text-text-secondary'>{label}</span>;

  return (
    <div className='flex flex-wrap items-center gap-2 text-text-secondary'>
      <label className='inline-flex items-center gap-1'>
        <input
          type='checkbox'
          checked={done}
          disabled={saving}
          aria-label={t('nativeSprint.toggleCompletion')}
          onChange={(event) => {
            if (!allowed.current || pending.current) return;
            const next = event.currentTarget.checked;

            pending.current = true;
            setSaving(true);
            setFailed(false);
            void update(next ? 'Yes' : 'No', undefined, {
              // Do not overwrite a changed checkbox or write into a property converted during load.
              shouldWrite: (current) =>
                allowed.current && Number(field?.get(YjsDatabaseKey.type)) === FieldType.Checkbox &&
                readSprintCheckbox(current?.get(YjsDatabaseKey.data)) === done,
            }).then((result) => {
              if (!pending.current) return;
              pending.current = false;
              setSaving(false);
              setFailed(result !== 'written');
            });
          }}
        />
        {label}
      </label>
      {failed && <span role='status'>{t('nativeSprint.completionNotSaved')}</span>}
    </div>
  );
}

function RowSprint({ sprint, rowId, doneField }: { sprint: VisibleRowSprint; rowId: string; doneField?: string }) {
  const { t, i18n } = useTranslation();
  const locale = (i18n?.resolvedLanguage ?? i18n?.language ?? 'en').startsWith('fa') ? 'fa-IR-u-ca-persian' : 'en';
  const formatter = useMemo(() => new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium', timeZone: 'UTC',
  }), [locale]);
  const start = sprintDay(sprint.start);
  const end = sprintDay(sprint.end);

  return (
    <div className='flex flex-wrap items-center gap-2 text-sm'>
      <h4 className='font-medium text-text-secondary'>{t('nativeSprint.label')}</h4>
      <span className='rounded border border-border-primary px-2 py-1'>{sprint.name}</span>
      <span className='text-text-secondary'>{t(`nativeSprint.phase.${sprint.phase}`)}</span>
      {sprint.phase !== 'closed' && doneField && (
        <LiveSprintStatus key={JSON.stringify([sprint.id, rowId, doneField])} rowId={rowId} fieldId={doneField} />
      )}
      {sprint.phase === 'closed' && (
        <span className='text-text-secondary'>
          {t(sprint.completedAtClose === undefined
            ? 'nativeSprint.unknownAtClose'
            : sprint.completedAtClose ? 'nativeSprint.completedAtClose' : 'nativeSprint.incompleteAtClose')}
        </span>
      )}
      {start && end && (
        <span className='text-text-secondary'>
          <time dateTime={sprint.start}>{formatter.format(start)}</time>
          {' – '}
          <time dateTime={sprint.end}>{formatter.format(end)}</time>
        </span>
      )}
    </div>
  );
}

/** Only show project links and sprint assignments in the mounted, authorized row result. */
export function DatabaseRowDependencies({ rowId }: { rowId: string }) {
  const { t } = useTranslation();
  const { dataSource, isDashboardWidget, templateEditingRowId, navigateToRow } = useDatabaseContext();
  const snapshot = usePublishedRowOrders();
  const rows = snapshot?.published ? snapshot.rows : undefined;
  const visibleIds = useMemo(() => new Set(rows?.map(({ id }) => id) ?? []), [rows]);
  const enabled = dataSource?.type !== 'history' && !isDashboardWidget && !templateEditingRowId &&
    Boolean(navigateToRow) && visibleIds.has(rowId);
  const { scope, extra } = useNativeViewExtra(enabled);
  const graph = useMemo(() => readNativeTaskDependencies(extra), [extra]);
  const { before, after } = useMemo(() => visibleTaskDependencies(graph, rowId, visibleIds), [graph, rowId, visibleIds]);

  const plan = useMemo(() => readNativeSprintPlan(extra), [extra]);
  const sprint = useMemo(() => visibleRowSprint(plan, rowId, visibleIds), [plan, rowId, visibleIds]);

  const hierarchy = useMemo(() => readNativeSubItems(extra), [extra]);
  const { parents, children } = useMemo(() => {
    const parent = hierarchy?.enabled ? hierarchy.parents.get(rowId) : undefined;
    const parents = parent && visibleIds.has(parent) ? [parent] : [];
    const children = hierarchy?.enabled && visibleIds.has(rowId)
      ? [...visibleIds].filter((id) => hierarchy.parents.get(id) === rowId)
      : [];

    return { parents, children };
  }, [hierarchy, rowId, visibleIds]);

  if (!enabled || (!before.length && !after.length && !sprint && !parents.length && !children.length)) return null;
  const open = (id: string) => {
    if (visibleIds.has(id)) navigateToRow?.(id);
  };

  return (
    <section aria-label={t(sprint || parents.length || children.length ? 'nativeSprint.project' : 'nativeTaskDependencies.title')} className='mb-2 flex flex-col gap-2 px-2 py-1'>
      {sprint && <RowSprint sprint={sprint} rowId={rowId} doneField={plan?.doneField} />}
      <Links key={`${scope}:${rowId}:parent`} label={t('nativeSubItems.parent')} rowIds={parents} onOpen={open} />
      <Links key={`${scope}:${rowId}:children`} label={t('nativeSubItems.children')} rowIds={children} onOpen={open} />
      <Links key={`${scope}:${rowId}:before`} label={t('nativeTaskDependencies.before')} rowIds={before} onOpen={open} />
      <Links key={`${scope}:${rowId}:after`} label={t('nativeTaskDependencies.after')} rowIds={after} onOpen={open} />
    </section>
  );
}
