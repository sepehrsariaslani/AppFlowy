import { type ReactNode, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useCellSelector, useDatabaseContext, useFieldSelector, useIsRowLoaded, usePrimaryFieldId, type GridGrouping } from '@/application/database-yjs';
import { FieldType } from '@/application/database-yjs/database.type';
import { useNativeViewExtra } from '@/application/database-yjs/hooks/useNativeViewExtra';
import { listVisibleSprintRows, readNativeSprintPlan, readSprintCheckbox, sprintDay, type NativeSprint } from '@/application/database-yjs/native-sprint-plan';
import { normalizeDatabaseSearchText } from '@/application/database-yjs/search-normalization';
import { createTimelineRowValuesStore } from '@/application/database-yjs/timeline-row-values-store';
import { YjsDatabaseKey, YjsEditorKey, type YDoc, type YSharedRoot } from '@/application/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toIntlLocale } from '@/i18n/intl-locale';
import { copyTextToClipboard } from '@/utils/copy';

const TASK_PAGE_SIZE = 20;
const NO_SEARCH_ROWS: string[] = [];
const NO_SEARCH_DOCS: Record<string, YDoc> = {};

// The stored model has no explicit next/last label. Pick by civil dates
// before applying the view filter so a hidden sprint isn't replaced by another.
function getPlanningSprintIds(sprints: Iterable<NativeSprint>) {
  const ids = new Set<string>();
  let next: NativeSprint | undefined;
  let last: NativeSprint | undefined;

  for (const sprint of sprints) {
    if (sprint.phase === 'active') ids.add(sprint.id);
    if (sprint.phase === 'planned' && (!next || sprint.start < next.start)) next = sprint;
    if (sprint.phase === 'closed' && (!last || sprint.end > last.end)) last = sprint;
  }
  if (next) ids.add(next.id);
  if (last) ids.add(last.id);
  return ids;
}
const sprintOutcomes = ['all', 'finished', 'unfinished', 'unknown'] as const;
type SprintOutcome = (typeof sprintOutcomes)[number];

function SprintTaskLink({ rowId, onOpen }: { rowId: string; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const fieldId = usePrimaryFieldId();
  const rowLoaded = useIsRowLoaded(rowId);
  const cell = useCellSelector({ rowId, fieldId: fieldId ?? '' });
  const name = typeof cell?.data === 'string' ? cell.data.trim() : '';

  return (
    <button
      type='button'
      className='block max-w-full truncate rounded px-2 py-1 text-start hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2'
      onClick={() => onOpen(rowId)}
    >
      {name || t(rowLoaded ? 'nativeTaskDependencies.untitled' : 'nativeTaskDependencies.loading')}
    </button>
  );
}

function useLoadedSprintTitles(rowIds: string[]) {
  const fieldId = usePrimaryFieldId();
  const { rowMap } = useDatabaseContext();
  const store = useMemo(() => createTimelineRowValuesStore<string>((_, doc) => {
    if (!fieldId) return undefined;
    const root = doc.getMap(YjsEditorKey.data_section) as YSharedRoot;
    const value = root.get(YjsEditorKey.database_row)?.get(YjsDatabaseKey.cells)?.get(fieldId)?.get(YjsDatabaseKey.data);

    return typeof value === 'string' ? normalizeDatabaseSearchText(value) : undefined;
  }), [fieldId]);

  useLayoutEffect(() => () => store.dispose(), [store]);
  useLayoutEffect(() => {
    // Only the active view's already loaded documents; never start a row loader.
    store.syncRows(rowIds, rowMap ?? NO_SEARCH_DOCS);
  }, [store, rowIds, rowMap]);

  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot).values;
}

function useLoadedSprintCompletion(fieldId: string | undefined, rowIds: string[]) {
  const { rowMap } = useDatabaseContext();
  const store = useMemo(() => createTimelineRowValuesStore<boolean>((_, doc) => {
    if (!fieldId) return undefined;
    const root = doc.getMap(YjsEditorKey.data_section) as YSharedRoot;
    const cells = root.get(YjsEditorKey.database_row)?.get(YjsDatabaseKey.cells);

    return cells ? readSprintCheckbox(cells.get(fieldId)?.get(YjsDatabaseKey.data)) : undefined;
  }), [fieldId]);

  useLayoutEffect(() => () => store.dispose(), [store]);
  useLayoutEffect(() => {
    store.syncRows(rowIds, rowMap ?? NO_SEARCH_DOCS);
  }, [store, rowIds, rowMap]);

  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot).values;
}

function SprintLiveTaskCompletion({ rowId, fieldId }: { rowId: string; fieldId: string }) {
  const { t } = useTranslation();
  const { field } = useFieldSelector(fieldId);
  const loaded = useIsRowLoaded(rowId);
  const cell = useCellSelector({ rowId, fieldId });

  if (Number(field?.get(YjsDatabaseKey.type)) !== FieldType.Checkbox) return null;
  const done = loaded ? readSprintCheckbox(cell?.data) : undefined;

  return <span className='px-2 text-xs text-text-secondary'>
    {t(done === true ? 'nativeSprint.completed' : done === false ? 'nativeSprint.unfinished' : 'nativeSprint.currentCompletionUnknown')}
  </span>;
}

function SprintOverviewEntry({ heading, rows, onOpen, visibleCompletion, liveDoneField, number, nameCollator }: {
  heading: ReactNode;
  rows: string[];
  number: Intl.NumberFormat;
  nameCollator: Intl.Collator;
  visibleCompletion?: ReadonlyMap<string, boolean>;
  liveDoneField?: string;
  onOpen?: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const [limit, setLimit] = useState(TASK_PAGE_SIZE);
  const taskList = useRef<HTMLUListElement>(null);
  const taskListId = useId();
  const moreTasksButton = useRef<HTMLButtonElement>(null);
  const fewerTasksTrigger = useRef<HTMLButtonElement | null>(null);
  const headingButton = useRef<HTMLButtonElement>(null);
  const nextTaskFocus = useRef<{ index: number; rowId: string; trigger: HTMLButtonElement } | undefined>(undefined);
  const [outcome, setOutcome] = useState<SprintOutcome>('all');
  const [taskQuery, setTaskQuery] = useState('');
  const [taskOrder, setTaskOrder] = useState<TaskOrder>('view');
  const taskOrderId = useId();
  const closeOutcomeCountId = useId();
  const { field: doneField } = useFieldSelector(liveDoneField ?? '');
  const checkboxId = liveDoneField && Number(doneField?.get(YjsDatabaseKey.type)) === FieldType.Checkbox
    ? liveDoneField : undefined;
  const [currentFilter, setCurrentFilter] = useState<{ fieldId: string; choice: SprintOutcome }>();
  // Don't resurrect a hidden filter when an earlier completion field reappears.
  useLayoutEffect(() => {
    if (currentFilter && currentFilter.fieldId !== checkboxId) setCurrentFilter(undefined);
  }, [checkboxId, currentFilter]);

  const currentOutcome = checkboxId && currentFilter?.fieldId === checkboxId ? currentFilter.choice : 'all';
  const filteringCurrent = Boolean(checkboxId && opened && currentOutcome !== 'all');
  const closeOutcomeCounts = useMemo(() => {
    if (!opened || !visibleCompletion) return undefined;
    const counts = { all: rows.length, finished: 0, unfinished: 0, unknown: 0 };

    for (const id of rows) {
      const saved = visibleCompletion.get(id);

      counts[saved === true ? 'finished' : saved === false ? 'unfinished' : 'unknown'] += 1;
    }

    return counts;
  }, [opened, rows, visibleCompletion]);
  const currentValues = useLoadedSprintCompletion(checkboxId, filteringCurrent ? rows : NO_SEARCH_ROWS);
  const taskSearchId = useId();
  const taskSearchInput = useRef<HTMLInputElement>(null);
  const clearTaskQuery = () => {
    setTaskQuery('');
    setLimit(TASK_PAGE_SIZE);
    taskSearchInput.current?.focus();
  };
  const taskTerms = normalizeDatabaseSearchText(taskQuery).split(/\s+/).filter(Boolean);
  const outcomeRows = useMemo(() => !visibleCompletion || outcome === 'all' ? rows : rows.filter((id) => {
    const saved = visibleCompletion.get(id);

    return outcome === 'finished' ? saved === true : outcome === 'unfinished' ? saved === false : saved === undefined;
  }), [rows, visibleCompletion, outcome]);
  const filteredRows = filteringCurrent ? outcomeRows.filter((id) => {
    const value = currentValues.get(id);

    return currentOutcome === 'finished' ? value === true : currentOutcome === 'unfinished' ? value === false : value === undefined;
  }) : outcomeRows;
  const sortTasks = taskOrder !== 'view';
  const titles = useLoadedSprintTitles(opened && (taskTerms.length || sortTasks) ? filteredRows : NO_SEARCH_ROWS);
  const matchedRows = taskTerms.length ? filteredRows.filter((id) => {
    const title = titles.get(id);

    return title !== undefined && taskTerms.every((term) => title.includes(term));
  }) : filteredRows;
  const shownRows = sortTasks ? [...matchedRows].sort((a, b) => {
    const first = titles.get(a);
    const second = titles.get(b);

    // Empty and unavailable titles remain visible and in input order at the end.
    if (!first || !second) return first ? -1 : second ? 1 : 0;
    const comparison = nameCollator.compare(first, second);

    return taskOrder === 'nameAscending' ? comparison : -comparison;
  }) : matchedRows;
  const transformed = taskTerms.length > 0 || filteringCurrent || Boolean(visibleCompletion && outcome !== 'all');
  const canResetReview = transformed || Boolean(taskQuery) || sortTasks;
  const resetTaskReview = () => {
    setOutcome('all');
    setCurrentFilter(undefined);
    setTaskOrder('view');
    setTaskQuery('');
    setLimit(TASK_PAGE_SIZE);
    nextTaskFocus.current = undefined;
    (taskSearchInput.current ?? headingButton.current)?.focus();
  };

  useLayoutEffect(() => {
    const fewerTrigger = fewerTasksTrigger.current;

    fewerTasksTrigger.current = null;
    if (fewerTrigger && !fewerTrigger.isConnected &&
        fewerTrigger.ownerDocument.activeElement === fewerTrigger.ownerDocument.body) {
      (moreTasksButton.current ?? headingButton.current)?.focus();
    }
    const pending = nextTaskFocus.current;

    if (!pending) return;
    nextTaskFocus.current = undefined;
    const active = pending.trigger.ownerDocument.activeElement;

    // The trigger may disappear on the final page. Don't move focus if
    // someone has already placed it on another control.
    if (active !== pending.trigger && (pending.trigger.isConnected || active !== pending.trigger.ownerDocument.body)) return;
    if (shownRows[pending.index] !== pending.rowId) {
      if (!pending.trigger.isConnected) headingButton.current?.focus();
      return;
    }
    taskList.current?.children.item(pending.index)?.querySelector('button')?.focus();
  }, [limit, shownRows]);

  return (
    <li>
      {onOpen ? (
        <button
          type='button'
          aria-expanded={opened}
          ref={headingButton}
          className='flex max-w-full flex-wrap gap-x-2 rounded text-start hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2'
          onClick={() => {
            if (opened) {
              setLimit(TASK_PAGE_SIZE);
              setTaskQuery('');
              setTaskOrder('view');
              setCurrentFilter(undefined);
            }
            setOpened(!opened);
          }}
        >
          {heading}
        </button>
      ) : <div className='flex flex-wrap gap-x-2'>{heading}</div>}
      {opened && onOpen && (
        <>
          {closeOutcomeCounts && (
            <div role='group' aria-label={t('nativeSprint.closeOutcomeScope')} className='my-1 flex flex-wrap gap-1'>
              {sprintOutcomes.map((choice) => (
                <Button key={choice} type='button' size='sm' variant={outcome === choice ? 'secondary' : 'ghost'}
                  aria-pressed={outcome === choice} aria-label={t(`nativeSprint.closeOutcomeChoices.${choice}`)}
                  aria-describedby={`${closeOutcomeCountId}-${choice}`} onClick={() => {
                    setOutcome(choice);
                    setLimit(TASK_PAGE_SIZE);
                  }}>
                  {t(`nativeSprint.closeOutcomeChoices.${choice}`)}
                  <span aria-hidden='true' className='tabular-nums text-text-secondary'>{number.format(closeOutcomeCounts[choice])}</span>
                  <span id={`${closeOutcomeCountId}-${choice}`} className='sr-only'>
                    {t('nativeSprint.closeOutcomeOptionCount', { value: number.format(closeOutcomeCounts[choice]) })}
                  </span>
                </Button>
              ))}
            </div>
          )}
          {checkboxId && (
            <div role='group' aria-label={t('nativeSprint.currentCompletionScope')} className='my-1 flex flex-wrap gap-1'>
              {sprintOutcomes.map((choice) => (
                <Button key={choice} type='button' size='sm' variant={currentOutcome === choice ? 'secondary' : 'ghost'}
                  aria-pressed={currentOutcome === choice} onClick={() => {
                    setCurrentFilter({ fieldId: checkboxId, choice });
                    setLimit(TASK_PAGE_SIZE);
                  }}>
                  {t(`nativeSprint.currentCompletionChoices.${choice}`)}
                </Button>
              ))}
            </div>
          )}
          {rows.length > 0 && (
            <div className='my-2 ms-2 max-w-sm'>
              <label htmlFor={taskSearchId} className='block text-xs text-text-secondary'>{t('nativeSprint.searchTaskTitles')}</label>
              <div className='flex min-w-0 flex-wrap items-center gap-2'>
                <Input ref={taskSearchInput} id={taskSearchId} type='search' dir='auto' maxLength={120} value={taskQuery}
                  aria-describedby={taskSearchId + '-hint'} className='h-8 min-w-0 flex-1'
                  onChange={(event) => {
                    setTaskQuery(event.currentTarget.value);
                    setLimit(TASK_PAGE_SIZE);
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || !taskQuery) return;
                    event.preventDefault();
                    event.stopPropagation();
                    clearTaskQuery();
                  }}
                />
                {taskQuery && (
                  <Button type='button' variant='ghost' size='sm' className='shrink-0' onClick={clearTaskQuery}>
                    {t('nativeSprint.clearTaskSearch')}
                  </Button>
                )}
              </div>
              <p id={taskSearchId + '-hint'} className='mt-1 text-xs text-text-secondary'>{t('nativeSprint.searchTaskTitlesHint')}</p>
              {(rows.length > 1 || sortTasks) && (
                <div className='mt-2 flex flex-wrap items-center gap-2'>
                  <label htmlFor={taskOrderId} className='text-xs text-text-secondary'>{t('nativeSprint.taskOrder')}</label>
                  <select id={taskOrderId} value={taskOrder}
                    className='max-w-full rounded-200 border border-border-primary bg-fill-content px-2 py-1 text-text-primary'
                    onChange={(event) => {
                      const next = taskOrderModes.find((choice) => choice === event.currentTarget.value);

                      if (next) {
                        if (next === 'view' && rows.length === 1) taskSearchInput.current?.focus();
                        setTaskOrder(next);
                        setLimit(TASK_PAGE_SIZE);
                      }
                    }}>
                    {taskOrderModes.map((choice) => (
                      <option key={choice} value={choice}>{t(`nativeSprint.reviewOrders.${choice}`)}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}
          <div role='status' className='ms-2 text-text-secondary'>
            {shownRows.length === 0
              ? t(taskTerms.length ? 'nativeSprint.noLoadedTaskTitleMatch' :
                filteringCurrent ? 'nativeSprint.noVisibleCurrentCompletion' : 'nativeSprint.noVisibleCloseOutcome')
              : transformed ? t('nativeSprint.matchedTaskCount', { value: number.format(shownRows.length) }) : null}
          </div>
          {canResetReview && (
            <Button type='button' variant='ghost' size='sm' className='ms-2' onClick={resetTaskReview}>
              {t('nativeSprint.resetTaskReview')}
            </Button>
          )}
          <ul id={taskListId} ref={taskList} className='ms-2 border-s border-border-primary'>
            {shownRows.slice(0, limit).map((id) => {
              const done = visibleCompletion?.get(id);
              return (
                <li key={id} className='flex min-w-0 flex-wrap items-baseline gap-x-1'>
                  <SprintTaskLink rowId={id} onOpen={onOpen} />
                  {visibleCompletion ? (
                    <span className='px-2 text-xs text-text-secondary'>
                      {t(done === true ? 'nativeSprint.completedAtClose' : done === false
                        ? 'nativeSprint.incompleteAtClose' : 'nativeSprint.unknownAtClose')}
                    </span>
                  ) : liveDoneField && <SprintLiveTaskCompletion rowId={id} fieldId={liveDoneField} />}
                </li>
              );
            })}
          </ul>
          {shownRows.length > limit && (
            <button type='button' ref={moreTasksButton} aria-controls={taskListId} className='rounded px-2 py-1 text-text-action'
              onClick={(event) => {
                const trigger = event.currentTarget;

                const rowId = shownRows[limit];

                if (rowId !== undefined && trigger.ownerDocument.activeElement === trigger) {
                  nextTaskFocus.current = { index: limit, rowId, trigger };
                }
                setLimit((previous) => previous + TASK_PAGE_SIZE);
              }}>
              {t('nativeSprint.moreTasks')}
            </button>
          )}
          {limit > TASK_PAGE_SIZE && shownRows.length > TASK_PAGE_SIZE && (
            <button type='button' aria-controls={taskListId} className='rounded px-2 py-1 text-text-action'
              onClick={(event) => {
                const trigger = event.currentTarget;

                if (trigger.ownerDocument.activeElement === trigger) fewerTasksTrigger.current = trigger;
                setLimit(TASK_PAGE_SIZE);
              }}>
              {t('nativeSprint.fewerTasks')}
            </button>
          )}
        </>
      )}
    </li>
  );
}

export function GridSprintOverview({ grouping }: { grouping: GridGrouping }) {
  const { dataSource, isDashboardWidget, isDocumentBlock, templateEditingRowId } = useDatabaseContext();
  const { rowOrders, visibleGroups, isGrouped, hydrating } = grouping;
  const enabled = !hydrating && Boolean(rowOrders?.length) && dataSource?.type !== 'history' &&
    !isDashboardWidget && !isDocumentBlock && !templateEditingRowId;
  const { scope, extra } = useNativeViewExtra(enabled);
  const rowIds = useMemo(() => {
    if (!enabled || !rowOrders) return NO_SEARCH_ROWS;

    // Visible groups further constrain the view without multiplying rows.
    const groupedIds = isGrouped ? new Set(visibleGroups.flatMap((group) => group.rows.map(({ id }) => id))) : undefined;

    return rowOrders.filter(({ id }) => !groupedIds || groupedIds.has(id)).map(({ id }) => id);
  }, [enabled, isGrouped, rowOrders, visibleGroups]);

  return <VisibleSprintOverview scope={scope} extra={extra} rowIds={rowIds} />;
}

/** Review only the rows passed in by the active layout, using its scoped metadata. */
export function VisibleSprintOverview({ scope, extra, rowIds }: {
  scope: string;
  extra: unknown;
  rowIds: string[];
}) {
  const { i18n } = useTranslation();
  const { navigateToRow } = useDatabaseContext();
  const plan = useMemo(() => readNativeSprintPlan(extra), [extra]);
  const planningIds = useMemo(() => getPlanningSprintIds(plan?.sprints.values() ?? []), [plan]);
  const summary = useMemo(() => plan && rowIds.length > 0 ? listVisibleSprintRows(plan, rowIds) : null, [plan, rowIds]);
  if (!summary || (!summary.sprints.length && (!summary.backlog.length || !plan?.sprints.size))) return null;

  return (
    <ScopedSprintOverview
      key={scope}
      summary={summary}
      planningIds={planningIds}
      liveDoneField={plan?.doneField}
      navigateToRow={navigateToRow}
      locale={i18n?.resolvedLanguage ?? i18n?.language ?? 'en'}
    />
  );
}

const reviewModes = ['all', 'planning', 'active', 'planned', 'closed', 'backlog'] as const;
const emptyReviewLabels = {
  all: 'nativeSprint.noBacklogInView',
  planning: 'nativeSprint.noPlanningInView',
  active: 'nativeSprint.noActiveInView',
  planned: 'nativeSprint.noPlannedInView',
  closed: 'nativeSprint.noClosedInView',
  backlog: 'nativeSprint.noBacklogInView',
} as const;
type SprintReviewMode = (typeof reviewModes)[number];
const planningPhaseOrder = { active: 0, planned: 1, closed: 2 } satisfies Record<NativeSprint['phase'], number>;
const orderModes = ['view', 'startNew', 'startOld', 'nameAscending', 'nameDescending'] as const;
type SprintOrder = (typeof orderModes)[number];
const taskOrderModes = ['view', 'nameAscending', 'nameDescending'] as const;
type TaskOrder = (typeof taskOrderModes)[number];

function ScopedSprintOverview({ summary, planningIds, liveDoneField, navigateToRow, locale }: {
  summary: ReturnType<typeof listVisibleSprintRows>;
  planningIds: ReadonlySet<string>;
  liveDoneField?: string;
  navigateToRow?: (id: string) => void;
  locale: string;
}) {
  const { t } = useTranslation();
  const number = useMemo(() => new Intl.NumberFormat(toIntlLocale(locale)), [locale]);
  const nameCollator = useMemo(() => new Intl.Collator(toIntlLocale(locale), {
    numeric: true, sensitivity: 'base',
  }), [locale]);
  const date = useMemo(() => new Intl.DateTimeFormat(toIntlLocale(locale), {
    dateStyle: 'medium', timeZone: 'UTC',
  }), [locale]);
  const sprintPeriod = (start: string, end: string) => {
    const first = sprintDay(start);
    const last = sprintDay(end);

    if (!first || !last) return null;
    return (
      <span className='max-w-full text-text-secondary'>
        <span className='sr-only'>{t('nativeSprint.dateRange')} </span>
        <time dateTime={start}>{date.format(first)}</time>
        {end !== start && <> – <time dateTime={end}>{date.format(last)}</time></>}
      </span>
    );
  };
  const [mode, setMode] = useState<SprintReviewMode>('all');
  const [query, setQuery] = useState('');
  const searchId = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  const overviewHeading = useRef<HTMLElement>(null);
  const orderId = useId();
  const scopeCountId = useId();
  const scopeCounts = useMemo(() => {
    const counts = {
      all: summary.backlog.length, planning: summary.backlog.length,
      backlog: summary.backlog.length, active: 0, planned: 0, closed: 0,
    };

    for (const { sprint, rows } of summary.sprints) {
      counts[sprint.phase] += rows.length;
      counts.all += rows.length;
      if (planningIds.has(sprint.id)) counts.planning += rows.length;
    }
    return counts;
  }, [summary, planningIds]);
  const [order, setOrder] = useState<SprintOrder>('view');
  const searchTerms = mode === 'backlog' ? [] : normalizeDatabaseSearchText(query).split(/\s+/).filter(Boolean);
  const searching = searchTerms.length > 0;
  const eligible = mode === 'backlog' ? [] :
    mode === 'all' ? summary.sprints : summary.sprints.filter(({ sprint }) =>
      mode === 'planning' ? planningIds.has(sprint.id) : sprint.phase === mode);
  // The view summary already excludes out-of-filter and hidden rows. Searching
  // never consults the full native plan or loads any additional row document.
  const matched = searching ? eligible.filter(({ sprint }) => {
    const name = normalizeDatabaseSearchText(sprint.name);

    return searchTerms.every((term) => name.includes(term));
  }) : eligible;
  const sprints = order === 'view' && mode !== 'planning' ? matched : [...matched].sort((a, b) => {
    if (order === 'view') return planningPhaseOrder[a.sprint.phase] - planningPhaseOrder[b.sprint.phase];

    if (order === 'nameAscending' || order === 'nameDescending') {
      const byName = nameCollator.compare(normalizeDatabaseSearchText(a.sprint.name), normalizeDatabaseSearchText(b.sprint.name));

      return order === 'nameAscending' ? byName : -byName;
    }

    // ISO civil start dates are already validated when reading the plan.
    if (a.sprint.start === b.sprint.start) return 0;
    const startComparison = a.sprint.start < b.sprint.start ? -1 : 1;

    return order === 'startOld' ? startComparison : -startComparison;
  });
  const backlog = mode === 'backlog' || ((mode === 'all' || mode === 'planning') && !searching) ? summary.backlog : [];
  const [copying, setCopying] = useState(false);
  const copyInFlight = useRef(false);

  const planningPhaseLabel = (phase: NativeSprint['phase']) => {
    if (mode === 'planning') {
      if (phase === 'planned') return t('nativeSprint.planningNext');
      if (phase === 'closed') return t('nativeSprint.planningLastClosed');
    }

    return t(`nativeSprint.phase.${phase}`);
  };

  const copyVisibleReview = async () => {
    if (copyInFlight.current || (!sprints.length && !backlog.length)) return;
    const lines = sprints.map(({ sprint, rows, atClose }) => {
      const first = sprintDay(sprint.start);
      const last = sprintDay(sprint.end);
      const name = sprint.name.replace(/\s+/gu, ' ').trim();
      const parts = [name, planningPhaseLabel(sprint.phase)];

      if (first && last) parts.push(sprint.start === sprint.end ? date.format(first) : `${date.format(first)} – ${date.format(last)}`);
      parts.push(t('nativeSprint.taskCount', { value: number.format(rows.length) }));
      if (atClose) {
        parts.push(t('nativeSprint.visibleCompletedAtClose', { value: number.format(atClose.completed) }));
        parts.push(t('nativeSprint.visibleIncompleteAtClose', {
          value: number.format(rows.length - atClose.completed - atClose.unknown),
        }));
        if (atClose.unknown) parts.push(t('nativeSprint.visibleUnknownAtClose', { value: number.format(atClose.unknown) }));
      }
      return parts.join(' · ');
    });
    if (backlog.length) {
      lines.push([t('nativeSprint.backlog'), t('nativeSprint.taskCount', { value: number.format(backlog.length) })].join(' · '));
    }
    copyInFlight.current = true;
    setCopying(true);
    try {
      await copyTextToClipboard([t('nativeSprint.visibleOnly'), ...lines].join('\n'));
      toast.success(t('nativeSprint.copyReviewSuccess'));
    } catch {
      toast.error(t('nativeSprint.copyReviewFailed'));
    } finally {
      copyInFlight.current = false;
      setCopying(false);
    }
  };

  return (
    <details className='mx-2 mb-1 shrink-0 rounded border border-border-primary px-2 py-1 text-sm'>
      <summary ref={overviewHeading} className='cursor-pointer rounded font-medium focus-visible:outline focus-visible:outline-2'>
        {t('nativeSprint.overview')}
      </summary>
      <p className='mt-1 text-text-secondary'>{t('nativeSprint.visibleOnly')}</p>
      <div role='group' aria-label={t('nativeSprint.reviewScope')} className='my-1 flex flex-wrap gap-1'>
        {reviewModes.map((choice) => (
          <Button key={choice} type='button' size='sm' variant={mode === choice ? 'secondary' : 'ghost'}
            aria-pressed={mode === choice} aria-label={t(`nativeSprint.reviewModes.${choice}`)}
            aria-describedby={`${scopeCountId}-${choice}`} onClick={() => {
              setMode(choice);
              if (choice === 'backlog') setQuery('');
            }}
          >{t(`nativeSprint.reviewModes.${choice}`)}
            <span aria-hidden='true' className='tabular-nums text-text-secondary'>{number.format(scopeCounts[choice])}</span>
            <span id={`${scopeCountId}-${choice}`} className='sr-only'>
              {t('nativeSprint.reviewScopeCount', { value: number.format(scopeCounts[choice]) })}
            </span>
          </Button>
        ))}
      </div>
      {mode !== 'backlog' && (summary.sprints.length > 0 || searching) && (
        <div className='my-2 max-w-sm'>
          <label htmlFor={searchId} className='mb-1 block text-text-secondary'>
            {t('nativeSprint.searchName')}
          </label>
          <div className='flex min-w-0 items-center gap-2'>
            <Input ref={searchInput} id={searchId} type='search' dir='auto' maxLength={120} value={query}
              className='h-8 min-w-0 flex-1' onChange={(event) => setQuery(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || !query) return;
                event.preventDefault();
                event.stopPropagation();
                setQuery('');
              }}
            />
            {query && (
              <Button type='button' variant='ghost' size='sm' className='shrink-0'
                onClick={() => {
                  setQuery('');
                  searchInput.current?.focus();
                }}>
                {t('nativeSprint.clearSearch')}
              </Button>
            )}
          </div>
        </div>
      )}
      {(eligible.length > 1 || (eligible.length === 1 && order !== 'view')) && (
        <div className='my-2 flex min-w-0 flex-wrap items-center gap-2'>
          <label htmlFor={orderId} className='text-text-secondary'>{t('nativeSprint.reviewOrder')}</label>
          <select id={orderId} value={order}
            className='max-w-full rounded-200 border border-border-primary bg-fill-content px-2 py-1 text-text-primary'
            onChange={(event) => {
              const next = orderModes.find((choice) => choice === event.currentTarget.value);

              if (next) {
                if (next === 'view' && eligible.length === 1) searchInput.current?.focus();
                setOrder(next);
              }
            }}>
            {orderModes.map((choice) => (
              <option key={choice} value={choice}>
                {t(mode === 'planning' && choice === 'view' ? 'nativeSprint.planningOrder' : `nativeSprint.reviewOrders.${choice}`)}
              </option>
            ))}
          </select>
        </div>
      )}
      {mode !== 'backlog' && (query || order !== 'view') && (
        <Button type='button' variant='ghost' size='sm' className='my-1' onClick={() => {
          setQuery('');
          setOrder('view');
          (searchInput.current ?? overviewHeading.current)?.focus();
        }}>
          {t('nativeSprint.resetSprintList')}
        </Button>
      )}
      {searching && sprints.length > 0 && (
        <p role='status' className='my-2 text-text-secondary'>
          {t('nativeSprint.sprintSearchResultCount', {
            sprints: number.format(sprints.length),
            tasks: number.format(sprints.reduce((count, item) => count + item.rows.length, 0)),
          })}
        </p>
      )}
      {(sprints.length > 0 || backlog.length > 0) && (
        <Button type='button' variant='outline' size='sm' className='my-1' loading={copying}
          onClick={() => void copyVisibleReview()}>
          {t('nativeSprint.copyReview')}
        </Button>
      )}
      {sprints.length === 0 && backlog.length === 0 ? (
        <p role='status' className='my-2 text-text-secondary'>
          {t(searching ? 'nativeSprint.noSprintSearchMatches' : emptyReviewLabels[mode])}
        </p>
      ) : (
        <ul key={mode} className='mt-1 max-h-44 space-y-1 overflow-y-auto'>
          {sprints.map(({ sprint, rows, atClose, visibleCompletion }) => (
            <SprintOverviewEntry key={`sprint:${sprint.id}`} rows={rows} onOpen={navigateToRow} visibleCompletion={visibleCompletion}
              liveDoneField={sprint.phase === 'closed' ? undefined : liveDoneField} number={number} nameCollator={nameCollator}
              heading={(
                <>
                  <span className='max-w-full truncate'>{sprint.name}</span>
                  <span className='text-text-secondary'>{planningPhaseLabel(sprint.phase)}</span>
                  {sprintPeriod(sprint.start, sprint.end)}
                  <span className='text-text-secondary'>{t('nativeSprint.taskCount', { value: number.format(rows.length) })}</span>
                  {atClose && (
                    <span className='text-text-secondary'>
                      {t('nativeSprint.visibleCompletedAtClose', { value: number.format(atClose.completed) })}
                      {' · '}{t('nativeSprint.visibleIncompleteAtClose', {
                        value: number.format(rows.length - atClose.completed - atClose.unknown),
                      })}
                      {atClose.unknown > 0 && (
                        <> · {t('nativeSprint.visibleUnknownAtClose', { value: number.format(atClose.unknown) })}</>
                      )}
                    </span>
                  )}
                </>
              )}
            />
          ))}
          {backlog.length > 0 && (
            <SprintOverviewEntry key='backlog' rows={backlog} onOpen={navigateToRow} liveDoneField={liveDoneField}
              number={number} nameCollator={nameCollator}
              heading={(
                <>
                  <span>{t('nativeSprint.backlog')}</span>
                  <span className='text-text-secondary'>{t('nativeSprint.taskCount', { value: number.format(backlog.length) })}</span>
                </>
              )}
            />
          )}
        </ul>
      )}
    </details>
  );
}
