import { type Dispatch, type ReactNode, type SetStateAction, useContext, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FieldVisibility, isAIFieldType, useCellSelector, useDatabaseContext, useFieldSelector, useFieldsSelector, usePrimaryFieldId, useRowMetaSelector } from '@/application/database-yjs';
import type { Row } from '@/application/database-yjs';
import { getRenderedBoardColumns } from '@/application/database-yjs/board-grouping';
import { DatabaseContext } from '@/application/database-yjs/context';
import { useNativeRowOpeningContext } from '@/application/database-yjs/hooks/useNativeRowOpeningContext';
import { useNativeViewExtra } from '@/application/database-yjs/hooks/useNativeViewExtra';
import { readNativeBoardPropertyIds } from '@/application/database-yjs/native-board-properties';
import { buildNativeBoardLanes, readNativeSubgroupSettings } from '@/application/database-yjs/native-subgroups';
import type { NativeSubgroupField } from '@/application/database-yjs/native-subgroups';
import { UIVariant, type YDoc } from '@/application/types';
import { useAIEnabled } from '@/components/app/app.hooks';
import { BoardBulkCardCheckbox, BoardBulkSelectionContext } from '@/components/database/board/BoardBulkSelection';
import { SubgroupBoardCover } from '@/components/database/components/board/card/SubgroupBoardCover';
import { useRenderColumn } from '@/components/database/components/board/column/useRenderColumn';
import CardField from '@/components/database/components/field/CardField';
import {
  readGallerySubgroupField,
  useNativeSubgroupValues,
} from '@/components/database/gallery/GallerySubgroupCards';

import { DatabaseBulkToolbar, useDatabaseBulkSelection } from '@/components/database/grid/DatabaseBulkSelection';
import { VisibleSprintOverview } from '@/components/database/grid/GridSprintOverview';
import { useAuthenticatedUserIdOptional, useIsAuthenticatedOptional } from '@/components/main/app.hooks';
import { useAppLocale } from '@/i18n/useAppLocale';

import { BoardCardPropertySelectionContext, BoardSprintViewContext } from './board-display-context';

const PAGE_SIZE = 50;
const COLUMN_LAYOUT = 'grid auto-cols-[16rem] grid-flow-col gap-2';

type BoardSubgroupProps = {
  children: ReactNode;
  columns: readonly { id: string }[];
  fieldId: string;
  groupResult: ReadonlyMap<string, Row[]>;
  groupingRows: Record<string, YDoc>;
};

export function BoardSubgroupLayout({ children, ...props }: BoardSubgroupProps) {
  const databaseContext = useDatabaseContext();
  const { dataSource, isDashboardWidget, isDocumentBlock } = databaseContext;
  const enabled = dataSource?.type !== 'history' && !isDashboardWidget;
  const { extra, scope } = useNativeViewExtra(enabled);
  const scopedDatabaseContext = useNativeRowOpeningContext(databaseContext, extra, 'board');
  const propertyIds = useMemo(() => enabled && !isDocumentBlock ? readNativeBoardPropertyIds(extra) : null,
    [enabled, extra, isDocumentBlock]);
  const settings = enabled ? readNativeSubgroupSettings(extra) : null;
  const fieldId = settings?.fieldId !== props.fieldId ? settings?.fieldId : undefined;
  const { field, clock } = useFieldSelector(fieldId ?? '');
  const model = useMemo(() => {
    void clock;
    return readGallerySubgroupField(fieldId ? field : undefined);
  }, [clock, field, fieldId]);

  return (
    <DatabaseContext.Provider value={scopedDatabaseContext}>
      <BoardCardPropertySelectionContext.Provider value={propertyIds}>
        {settings && fieldId && model ? (
          <BoardSubgroupMode
            {...props}
            key={JSON.stringify([scope, fieldId, props.fieldId])}
            secondaryFieldId={fieldId}
            model={model}
            hideEmpty={settings.hideEmpty}
            sprintView={{ scope, extra }}
          >
            {children}
          </BoardSubgroupMode>
        ) : (
          <BoardSprintViewContext.Provider value={!fieldId && enabled ? { scope, extra } : null}>
            {children}
          </BoardSprintViewContext.Provider>
        )}
      </BoardCardPropertySelectionContext.Provider>
    </DatabaseContext.Provider>
  );
}

function BoardSubgroupMode({
  children, columns, fieldId, groupResult, groupingRows, model, secondaryFieldId, hideEmpty, sprintView,
}: BoardSubgroupProps & {
  model: NativeSubgroupField;
  secondaryFieldId: string;
  hideEmpty: boolean;
  sprintView: { scope: string; extra: unknown };
}) {
  const { t } = useTranslation();
  const [regular, setRegular] = useState(false);
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set());
  const visible = useMemo(() => getRenderedBoardColumns(columns, groupResult), [columns, groupResult]);

  if (!visible.length) return <>{children}</>;

  return (
    <div className='flex h-full min-h-0 flex-col'>
      <div className='flex flex-wrap items-center gap-2 px-3 py-2 text-sm text-text-secondary'>
        <button
          className='rounded-md px-2 py-1 text-text-primary hover:bg-fill-content-hover focus-visible:ring-1 focus-visible:ring-fill-theme-thick'
          onClick={() => setRegular((value) => !value)}
          type='button'
        >
          {t(regular ? 'board.showSubgroupBoard' : 'board.showRegularBoard')}
        </button>
      </div>
      {regular ? (
        <BoardSprintViewContext.Provider value={sprintView}>
          {children}
        </BoardSprintViewContext.Provider>
      ) : (
        <BoardLanes
          columns={visible}
          closed={closed}
          setClosed={setClosed}
          fieldId={fieldId}
          groupResult={groupResult}
          groupingRows={groupingRows}
          model={model}
          secondaryFieldId={secondaryFieldId}
          hideEmpty={hideEmpty}
          sprintView={sprintView}
        />
      )}
    </div>
  );
}

function BoardLanes({
  columns, fieldId, groupResult, groupingRows, model, secondaryFieldId, hideEmpty, closed, setClosed, sprintView,
}: Omit<BoardSubgroupProps, 'children'> & {
  model: NativeSubgroupField;
  secondaryFieldId: string;
  hideEmpty: boolean;
  closed: ReadonlySet<string>;
  setClosed: Dispatch<SetStateAction<ReadonlySet<string>>>;
  sprintView: { scope: string; extra: unknown };
}) {
  const { t } = useTranslation();
  const primaryFieldId = usePrimaryFieldId();
  const fields = useFieldsSelector();
  const aiEnabled = useAIEnabled();
  const allowedProperties = useContext(BoardCardPropertySelectionContext);
  const propertyIds = useMemo(() => fields.filter((field) => (
    !field.isPrimary && field.fieldId !== primaryFieldId && field.fieldId !== fieldId &&
    field.visibility !== FieldVisibility.AlwaysHidden && (aiEnabled || !isAIFieldType(field.fieldType)) &&
    (!allowedProperties || allowedProperties.has(field.fieldId))
  )).map(({ fieldId }) => fieldId), [aiEnabled, allowedProperties, fieldId, fields, primaryFieldId]);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const lanePanelPrefix = useId();
  const [jumpLane, setJumpLane] = useState('');
  const jumpSelectId = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const nextFocus = useRef<{ trigger: HTMLButtonElement; firstNewIndex: number } | null>(null);

  useLayoutEffect(() => {
    const pending = nextFocus.current;
    const container = scroller.current;
    if (!pending || !container) return;
    nextFocus.current = null;

    const { activeElement, body } = container.ownerDocument;

    if (activeElement !== pending.trigger && activeElement !== body) return;
    const card = container.querySelectorAll('[data-board-subgroup-placement]')[pending.firstNewIndex];
    const control = card?.querySelector<HTMLElement>('input[type="checkbox"]:enabled, [data-board-subgroup-card-button]:enabled');

    (control ?? container).focus();
  }, [limit]);
  const columnIds = useMemo(() => columns.map(({ id }) => id), [columns]);
  const locale = useAppLocale();
  const number = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const columnCounts = useMemo(() => new Map(columnIds.map((id) => {
    const rowIds = new Set((groupResult.get(id) ?? []).map((row) => row.id));

    rowIds.delete('');
    rowIds.delete('new_card');
    return [id, rowIds.size] as const;
  })), [columnIds, groupResult]);
  const visibleRows = useMemo(() => {
    const unique = new Map<string, Row>();

    for (const id of columnIds) {
      for (const row of groupResult.get(id) ?? []) unique.set(row.id, row);
    }

    return [...unique.values()];
  }, [columnIds, groupResult]);
  const values = useNativeSubgroupValues(model.kind, secondaryFieldId, visibleRows, groupingRows);
  const lanes = useMemo(() => buildNativeBoardLanes({
    visibleColumnIds: columnIds, groupResult, field: model, values, hideEmpty,
  }), [columnIds, groupResult, hideEmpty, model, values]);
  const projection = useMemo(() => {
    let remaining = limit;
    let totalOpenPlacements = 0;
    const rowIds = new Set<string>();
    const sections = lanes.map((lane) => {
      const expanded = !closed.has(lane.id);
      const shownColumns = expanded ? columns.map(({ id }) => {
        const rows = lane.rowsByColumn.get(id) ?? [];
        const shown = rows.slice(0, remaining);

        totalOpenPlacements += rows.length;
        remaining -= shown.length;
        if (primaryFieldId) {
          for (const row of shown) {
            if (row.id && row.id !== 'new_card') rowIds.add(row.id);
          }
        }

        return { id, shown };
      }) : [];

      return { lane, expanded, shownColumns };
    });

    return { sections, rowIds, totalOpenPlacements };
  }, [closed, columns, lanes, limit, primaryFieldId]);
  const { activeViewId, databaseDoc, canWrite, readOnly, dataSource, isDocumentBlock,
    isDashboardWidget, templateEditingRowId, variant, workspaceId } = useDatabaseContext();
  const authenticated = useIsAuthenticatedOptional();
  const accountId = useAuthenticatedUserIdOptional();
  const sprintRowIds = useMemo(() => [...projection.rowIds], [projection.rowIds]);
  const scope = useMemo(() => ({ activeViewId, databaseDoc, fieldId, secondaryFieldId }),
    [activeViewId, databaseDoc, fieldId, secondaryFieldId]);
  const canSelect = Boolean(activeViewId) && canWrite === true && readOnly === false &&
    !isDocumentBlock && !isDashboardWidget && !templateEditingRowId &&
    variant !== UIVariant.Publish && dataSource?.type !== 'history';
  const mode = useDatabaseBulkSelection({ canSelect, rowIds: projection.rowIds, scope });
  const bulkContext = useMemo(() => mode.active ? {
    selection: mode.selection, busy: mode.busy, rowIds: projection.rowIds,
  } : null, [mode.active, mode.selection, mode.busy, projection.rowIds]);
  const jumpIndex = lanes.findIndex(({ id }) => id === jumpLane);

  useLayoutEffect(() => {
    if (jumpLane && jumpIndex < 0) setJumpLane('');
  }, [jumpIndex, jumpLane]);

  const jumpToLane = () => {
    const container = scroller.current;
    if (!container || jumpIndex < 0) return;
    const target = container.ownerDocument.getElementById(`${lanePanelPrefix}-${jumpIndex}-toggle`);
    if (!target || !container.contains(target)) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  };
  const anyOpen = projection.sections.some(({ expanded }) => expanded);
  const anyClosed = projection.sections.some(({ expanded }) => !expanded);
  const setAllVisibleLanes = (open: boolean) => {
    if (mode.active || mode.busy || (open ? !anyClosed : !anyOpen)) return;
    setClosed((previous) => {
      const next = new Set(previous);

      for (const { id } of lanes) {
        if (open) next.delete(id);
        else next.add(id);
      }

      return next;
    });
  };
  const sections = projection.sections.map(({ lane, expanded, shownColumns }, index) => {
    const panelId = `${lanePanelPrefix}-${index}`;

    return (
      <section data-testid={`board-subgroup-${lane.id}`} key={lane.id}>
        <h4>
          <button
            aria-expanded={expanded}
            aria-controls={panelId}
            id={`${panelId}-toggle`}
            className='my-2 flex items-center gap-2 rounded-md px-2 py-1 text-sm font-medium hover:bg-fill-content-hover focus-visible:ring-1 focus-visible:ring-fill-theme-thick'
            onClick={() => setClosed((current) => {
              const next = new Set(current);

              if (next.has(lane.id)) next.delete(lane.id);
              else next.add(lane.id);
              return next;
            })}
            type='button'
          >
            <bdi dir='auto'>{lane.label ?? t(`gallery.subgroups.${lane.id}`)}</bdi>
            <bdi dir='ltr' className='text-text-secondary'>{number.format(lane.uniqueCount)}</bdi>
          </button>
        </h4>
        <div id={panelId} hidden={!expanded} className={expanded ? COLUMN_LAYOUT : undefined}>
            {expanded ? shownColumns.map(({ id, shown }) => (
              <div className='min-w-0 space-y-2 rounded-md bg-surface-layer-01 p-2' data-column-id={id} key={id}>
                {primaryFieldId ? shown.map((row) => (
                  <SubgroupTask fieldId={primaryFieldId} key={row.id} propertyIds={propertyIds} rowId={row.id} />
                )) : null}
              </div>
            )) : null}
        </div>
      </section>
    );
  });

  return (
    <>
      <DatabaseBulkToolbar canSelect={canSelect} mode={mode} testId='board-subgroup-bulk-toolbar'
        startDisabled={!projection.rowIds.size} />
      {canSelect && authenticated && accountId && workspaceId && !mode.active && sprintRowIds.length > 0 && (
        <VisibleSprintOverview scope={sprintView.scope} extra={sprintView.extra} rowIds={sprintRowIds} />
      )}
      {!canSelect ? <span className='px-3 text-sm text-text-secondary'>{t('board.subgroupReadOnly')}</span> : null}
      {lanes.length > 1 && (
        <div className='flex flex-wrap gap-2 px-3 py-1 text-sm'>
          <button type='button' aria-disabled={!anyOpen || mode.active || mode.busy}
            className='rounded-md px-2 py-1 focus-visible:ring-1 focus-visible:ring-fill-theme-thick aria-disabled:opacity-50'
            onClick={() => setAllVisibleLanes(false)}>{t('board.collapseVisibleSubgroups')}</button>
          <button type='button' aria-disabled={!anyClosed || mode.active || mode.busy}
            className='rounded-md px-2 py-1 focus-visible:ring-1 focus-visible:ring-fill-theme-thick aria-disabled:opacity-50'
            onClick={() => setAllVisibleLanes(true)}>{t('board.expandVisibleSubgroups')}</button>
          <div className='flex min-w-0 flex-wrap items-center gap-2'>
            <label htmlFor={jumpSelectId}>{t('board.subgroupJumpLabel')}</label>
            <select id={jumpSelectId} value={jumpIndex < 0 ? '' : jumpLane}
              className='min-w-0 max-w-full rounded-md border border-border-primary bg-fill-content px-2 py-1 text-text-primary'
              onChange={(event) => setJumpLane(event.currentTarget.value)}>
              <option value=''>{t('board.subgroupJumpPlaceholder')}</option>
              {lanes.map((lane) => (
                <option key={lane.id} value={lane.id} dir='auto'>
                  {t('board.subgroupJumpOption', {
                    name: lane.label ?? t(`gallery.subgroups.${lane.id}`),
                    total: number.format(lane.uniqueCount),
                  })}
                </option>
              ))}
            </select>
            <button type='button' disabled={jumpIndex < 0} onClick={jumpToLane}
              className='rounded-md px-2 py-1 focus-visible:ring-1 focus-visible:ring-fill-theme-thick disabled:opacity-50'>
              {t('board.subgroupJumpGo')}
            </button>
          </div>
        </div>
      )}
      <BoardBulkSelectionContext.Provider value={bulkContext}>
        <div ref={scroller} tabIndex={0} role='region' aria-label={t('board.subgroupBoardRegion')}
          className='appflowy-custom-scroller min-h-0 flex-1 overflow-auto px-3 pb-3 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-border-theme-thick'
          data-testid='board-subgroups'>
          <div className='w-fit min-w-full'>
            <div className={COLUMN_LAYOUT}>
              {columns.map(({ id }) => (
                <SubgroupColumnHeader count={number.format(columnCounts.get(id) ?? 0)} fieldId={fieldId} id={id} key={id} />
              ))}
            </div>
            {sections}
            <div role='status'>
              {!anyOpen && anyClosed && (
                <p className='mt-2 px-2 text-sm text-text-secondary'>{t('board.subgroupAllCollapsed')}</p>
              )}
            </div>
            {primaryFieldId && projection.totalOpenPlacements > PAGE_SIZE && (
              <p role='status' data-testid='board-subgroup-page-count' className='mt-2 px-2 text-sm text-text-secondary'>
                {t('board.subgroupPageCount', {
                  shown: number.format(Math.min(limit, projection.totalOpenPlacements)),
                  total: number.format(projection.totalOpenPlacements),
                })}
              </p>
            )}
            {primaryFieldId && limit > PAGE_SIZE && projection.totalOpenPlacements > PAGE_SIZE && (
              <button type='button' aria-disabled={mode.active || mode.busy}
                className='mt-2 rounded-md px-2 py-1 text-sm hover:bg-fill-content-hover focus-visible:ring-1 focus-visible:ring-fill-theme-thick aria-disabled:opacity-50'
                onClick={(event) => {
                  if (mode.active || mode.busy) return;
                  const container = scroller.current;

                  if (container) {
                    if (container.ownerDocument.activeElement === event.currentTarget) container.focus({ preventScroll: true });
                    container.scrollTop = 0;
                  }
                  setLimit(PAGE_SIZE);
                }}>
                {t('board.subgroupFirstPage')}
              </button>
            )}
            {projection.totalOpenPlacements > limit ? (
              <button className='mt-2 rounded-md px-2 py-1 text-sm hover:bg-fill-content-hover' onClick={(event) => {
                const trigger = event.currentTarget;

                if (trigger.ownerDocument.activeElement === trigger) nextFocus.current = { trigger, firstNewIndex: limit };
                setLimit((n) => n + PAGE_SIZE);
              }} type='button'>
                {t('grid.row.loadMore')}
              </button>
            ) : null}
          </div>
        </div>
      </BoardBulkSelectionContext.Provider>
    </>
  );
}

function SubgroupColumnHeader({ count, fieldId, id }: { count: string; fieldId: string; id: string }) {
  const { t } = useTranslation();
  const { header } = useRenderColumn(id, fieldId);

  return (
    <div className='flex min-w-0 items-center justify-between gap-2 rounded-md bg-surface-layer-01 px-2 py-1 text-sm'>
      <span className='min-w-0 truncate'>{header}</span>
      <bdi aria-hidden='true' className='shrink-0 tabular-nums text-text-secondary'
        data-testid={`board-subgroup-column-count-${id}`}>{count}</bdi>
      <span className='sr-only'>{t('board.subgroupColumnCount', { value: count })}</span>
    </div>
  );
}

function SubgroupTask({ fieldId, propertyIds, rowId }: { fieldId: string; propertyIds: string[]; rowId: string }) {
  const { t } = useTranslation();
  const { navigateToRow } = useDatabaseContext();
  const selecting = useContext(BoardBulkSelectionContext) !== null;
  const cell = useCellSelector({ fieldId, rowId });
  const meta = useRowMetaSelector(rowId);
  const title = typeof cell?.data === 'string' && cell.data.trim() ? cell.data : t('grid.row.titlePlaceholder');

  return (
    <div className='overflow-hidden rounded-md bg-surface-primary shadow-card' data-board-subgroup-placement=''>
      <BoardBulkCardCheckbox rowId={rowId} />
      <button
        className='block w-full truncate px-2 py-2 text-start text-sm font-medium disabled:cursor-default enabled:hover:bg-fill-content-hover focus-visible:ring-1 focus-visible:ring-fill-theme-thick'
        data-board-subgroup-card-button=''
        data-testid={`board-subgroup-task-${rowId}`}
        disabled={selecting || !navigateToRow}
        onClick={() => { if (!selecting) navigateToRow?.(rowId); }}
        type='button'
      >
        <SubgroupBoardCover cover={meta?.cover} />
        <span className='block truncate'>{title}</span>
      </button>
      {propertyIds.length ? (
        <div className='flex min-w-0 flex-col gap-1 px-2 pb-2' data-testid={`board-subgroup-properties-${rowId}`}>
          {propertyIds.map((propertyId) => (
            <CardField fieldId={propertyId} forceReadOnly key={propertyId} rowId={rowId} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
