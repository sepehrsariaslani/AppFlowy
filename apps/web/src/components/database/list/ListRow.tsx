import { type CSSProperties, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  FieldType,
  parseRelationTypeOption,
  parseSelectOptionTypeOptions,
  SelectOptionColor,
  useCellSelector,
  useDatabaseContext,
  useFieldSelector,
  useIsRowLoaded,
  useReadOnly,
  useRowCommentCount,
  useRowMetaSelector,
} from '@/application/database-yjs';
import { readButtonProperty } from '@/application/database-yjs/button-property';
import type { Column, Row } from '@/application/database-yjs';
import type { RelationTypeOption } from '@/application/database-yjs/fields/relation/relation.type';
import { boardColumnTint } from '@/application/database-yjs/board-column-color';
import { getChecked } from '@/application/database-yjs/fields/checkbox/utils';
import type { ListCardPreviewMode, ListPageOpenMode, ListRowDensity } from '@/application/database-yjs/list-view-settings';
import { GalleryCardPreview, YjsDatabaseKey } from '@/application/types';
import { ReactComponent as DocumentIcon } from '@/assets/icons/doc.svg';
import { ReactComponent as CommentIcon } from '@/assets/icons/titlebar_comment.svg';
import { Cell } from '@/components/database/components/cell/Cell';
import { DropRowIndicator } from '@/components/database/components/drag-and-drop/DropRowIndicator';
import { type Edge, useRowDnd as useListRowDnd } from '@/components/database/components/drag-and-drop/useRowDnd';
import { GalleryPreview } from '@/components/database/gallery/GalleryPreview';
import { cn } from '@/lib/utils';
import { isFlagEmoji } from '@/utils/emoji';

import { LIST_ROW_ACTIONS_WIDTH, LIST_ROW_HEIGHT, LIST_ROW_NARROW_HEIGHT } from './list.constants';
import {
  getListLeadingFieldMinWidth,
  isListRowInteractiveTarget,
  resolveListPrimaryIndicator,
  splitListFields,
} from './list.utils';
import { ListCell } from './ListCell';
import { ListRowActions } from './ListRowActions';
import { useListRowLayout, useListShowCoverValue, useListShowIconValue } from './ListRowLayout';
import { ListRowPeekButton } from './ListRowPeekButton';
import { ListRowPreview } from './ListRowPreview';
import { useListHasSorts } from './ListSortState';


// Static, so the per-row re-renders skip it.
const documentIndicatorIcon = <DocumentIcon aria-hidden='true' className='mr-1 rtl:mr-0 rtl:ml-1 h-5 w-5 shrink-0 text-icon-secondary' />;
// Flutter row tint currently resolves the first nine select colours to theme tints.
const LIST_ROW_TINT_COLORS = new Set<string>(Object.values(SelectOptionColor).slice(0, 9));
const EDITABLE_LIST_PROPERTY_TYPES = new Set<FieldType>([
  FieldType.RichText, FieldType.Number, FieldType.DateTime, FieldType.SingleSelect,
  FieldType.MultiSelect, FieldType.URL, FieldType.Person,
]);

// Desktop desktopListCardCellStyleMap: caption.standard (12/18) in text-primary.
const listCellStyle: CSSProperties = {
  alignItems: 'center',
  color: 'var(--text-primary)',
  display: 'flex',
  fontSize: 12,
  lineHeight: '18px',
  maxWidth: '100%',
  minHeight: 20,
  overflow: 'hidden',
  textAlign: 'start',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

const listPrimaryCellStyle: CSSProperties = {
  ...listCellStyle,
  color: 'var(--text-primary)',
  fontSize: 14,
  fontWeight: 500,
  lineHeight: '20px',
};

type ListPropertyCellProps = { field: Column; leading?: boolean; rowId: string };

function ListPropertyCell(props: ListPropertyCellProps) {
  if (props.field.fieldType === FieldType.Relation) return <ListRelationPropertyCell {...props} />;
  return <ListEditablePropertyCell {...props} />;
}

function ListRelationPropertyCell(props: ListPropertyCellProps) {
  const { field, clock } = useFieldSelector(props.field.fieldId);
  const { activeViewId, workspaceId } = useDatabaseContext();
  const target = useMemo(() => {
    if (!field || Number(field.get(YjsDatabaseKey.type)) !== FieldType.Relation) return undefined;
    const option = parseRelationTypeOption(field);

    return typeof option.database_id === 'string' && option.database_id.trim() && !option.is_two_way
      ? option
      : undefined;
    // Yjs field options may mutate in place; the selector's clock reports it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock, field]);

  return <ListEditablePropertyCell key={JSON.stringify([workspaceId, activeViewId, clock, target])}
    {...props} existingRelationTarget={target} />;
}

function ListEditablePropertyCell({ field, leading, rowId, existingRelationTarget }:
  ListPropertyCellProps & { existingRelationTarget?: RelationTypeOption }) {
  const cell = useCellSelector({ fieldId: field.fieldId, rowId });
  const { field: liveField } = useFieldSelector(field.fieldId);
  const { t } = useTranslation();
  const readOnly = useReadOnly();
  const { canWrite, dataSource, localSubtable } = useDatabaseContext();
  const isLoaded = useIsRowLoaded(rowId);
  const [editing, setEditing] = useState(false);
  const minWidth = leading ? getListLeadingFieldMinWidth(field.fieldType) : undefined;
  const fieldReadOnly = field.localSubtableField ? !localSubtable?.canWrite : readOnly;
  const fieldCanWrite = field.localSubtableField ? Boolean(localSubtable?.canWrite) : canWrite !== false;
  const button = Boolean(readButtonProperty(liveField));
  const editable = !button && !fieldReadOnly && fieldCanWrite && dataSource?.type !== 'history' && isLoaded &&
    (field.fieldType === FieldType.Relation
      ? canWrite === true && Boolean(existingRelationTarget)
      : field.fieldType !== undefined && EDITABLE_LIST_PROPERTY_TYPES.has(field.fieldType));
  const interactive = button || field.fieldType === FieldType.Checkbox || editable;
  const label = t('list.editProperty', { name: field.fieldName || t('list.propertyFallback') });

  useEffect(() => {
    if (!editable) setEditing(false);
  }, [editable]);

  return (
    <div
      className={cn(
        'list-property-cell flex min-h-5 min-w-0 items-center text-xs leading-[18px] text-text-primary',
        !editing && 'h-5 overflow-hidden',
        editable && 'cursor-pointer rounded-200 hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-1 focus-visible:outline-fill-theme-thick',
        interactive ? 'pointer-events-auto' : 'pointer-events-none',
        // Desktop pads every trailing cell 12px on the left, the first one included.
        !leading && 'shrink-0 pl-3 rtl:pl-0 rtl:pr-3'
      )}
      data-field-id={field.fieldId}
      data-list-interactive={editable || button ? 'true' : undefined}
      data-testid={`list-field-${field.fieldId}-${rowId}`}
      aria-label={editable ? label : undefined}
      role={editable && !editing ? 'button' : undefined}
      tabIndex={editable && !editing ? 0 : undefined}
      onClick={editable ? (event) => {
        // Menus are portaled, but React still bubbles their clicks through
        // this row. Do not navigate when a property value is selected.
        event.stopPropagation();
        if (!editing) setEditing(true);
      } : undefined}
      onKeyDown={editable && !editing ? (event) => {
        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          event.stopPropagation();
          setEditing(true);
        }
      } : undefined}
      style={{ minWidth: minWidth ?? (editable ? 20 : undefined) }}
    >
      {editing && editable ? (
        <Cell cell={cell || undefined} fieldId={field.fieldId} rowId={rowId}
          style={{ ...listCellStyle, overflow: 'visible', minWidth: 80 }} editing setEditing={setEditing}
          existingRelationTarget={existingRelationTarget} wrap={false} readOnly={fieldReadOnly} />
      ) : <ListCell cell={cell || undefined} field={field} rowId={rowId} style={listCellStyle}
        disableEditing={fieldReadOnly || !isLoaded || !fieldCanWrite || dataSource?.type === 'history'} />}
    </div>
  );
}

function ListPrimaryField({ field, rowId }: { field: Column; rowId: string }) {
  const { t } = useTranslation();
  const { readOnly, readOnlyPresentation } = useDatabaseContext();
  const renderRowIcon = readOnly ? readOnlyPresentation?.renderRowIcon : undefined;
  const cell = useCellSelector({ fieldId: field.fieldId, rowId });
  const meta = useRowMetaSelector(rowId);
  const commentCount = useRowCommentCount(rowId);
  const isRowLoaded = useIsRowLoaded(rowId);
  const showIcon = useListShowIconValue();
  const showCover = useListShowCoverValue();
  const hasCover = showCover && Boolean(meta?.cover?.data);
  const indicator = showIcon ? resolveListPrimaryIndicator(meta) : 'none';

  return (
    <div
      className={cn(
        'list-primary-field flex min-w-0 max-w-full shrink items-center overflow-hidden',
        hasCover ? 'min-h-8' : 'h-5'
      )}
      data-primary-indicator={indicator}
      data-testid={`list-primary-cell-${rowId}`}
    >
      {hasCover ? (
        <div
          aria-hidden='true'
          className='mr-2 h-8 w-12 shrink-0 overflow-hidden rounded-200 rtl:mr-0 rtl:ml-2'
          data-testid={`list-row-cover-${rowId}`}
        >
          <GalleryPreview fitImage={false} meta={meta} preview={GalleryCardPreview.PageCover} rowId={rowId} />
        </div>
      ) : null}
      {renderRowIcon ? renderRowIcon(rowId) : indicator === 'icon' ? (
        <span
          aria-hidden='true'
          className={cn(
            'mr-1.5 rtl:mr-0 rtl:ml-1.5 flex h-4 w-4 shrink-0 items-center justify-center text-base leading-4',
            meta?.icon && isFlagEmoji(meta.icon) && 'icon'
          )}
        >
          {meta?.icon}
        </span>
      ) : indicator === 'document' ? (
        documentIndicatorIcon
      ) : null}
      <div className='flex min-w-0 max-w-full shrink items-center overflow-hidden'>
        {isRowLoaded ? (
          <Cell
            cell={cell || undefined}
            fieldId={field.fieldId}
            placeholder={indicator === 'none' ? t('grid.row.titlePlaceholder') : ''}
            readOnly
            rowId={rowId}
            style={listPrimaryCellStyle}
            wrap={false}
          />
        ) : (
          <span
            aria-label={t('grid.row.loading', 'Loading row')}
            className='h-3.5 w-3.5 animate-spin rounded-full border border-border-primary border-t-fill-theme-thick'
            role='status'
          />
        )}
      </div>
      {commentCount > 0 ? (
        <span
          aria-label={t('comments.count', { count: commentCount, defaultValue: `${commentCount} comments` })}
          className='ml-1 rtl:ml-0 rtl:mr-1 flex shrink-0 items-center gap-0.5 text-xs text-text-tertiary'
          data-testid={`list-row-comment-count-${rowId}`}
        >
          <CommentIcon aria-hidden='true' className='h-3.5 w-3.5' />
          {commentCount}
        </span>
      ) : null}
    </div>
  );
}

export interface ListRowProps {
  fields: Column[];
  groupFieldId?: string;
  groupId?: string;
  onDropRow?: (sourceRowId: string, targetRowId: string, edge: Edge) => void;
  reorderable: boolean;
  hideRowActions?: boolean;
  subItemCount?: number;
  rowId: string;
  rowOrders: Row[];
  previewMode?: ListCardPreviewMode;
  openMode?: ListPageOpenMode;
  rowDensity?: ListRowDensity;
  colorFieldId?: string;
  colorUnchecked?: boolean;
}

interface ListRowContentProps extends ListRowProps {
  rowTint?: string;
}

function ListRowContent({
  fields,
  groupFieldId,
  groupId,
  onDropRow,
  reorderable,
  hideRowActions,
  subItemCount,
  rowId,
  rowOrders,
  previewMode = 'content',
  openMode,
  rowDensity = 'compact',
  rowTint,
}: ListRowContentProps) {
  const { t, i18n } = useTranslation();
  const displaySubItemCount = subItemCount ? new Intl.NumberFormat(i18n?.resolvedLanguage || 'en').format(subItemCount) : undefined;
  const rowRef = useRef<HTMLDivElement | null>(null);
  const dragHandleRef = useRef<HTMLDivElement | null>(null);
  const readOnly = useReadOnly();
  const hasSorts = useListHasSorts();
  const { bindRowSync, navigateToRow, readOnlyPresentation } = useDatabaseContext();
  const layout = useListRowLayout();
  const narrow = layout === 'narrow';
  const comfortable = rowDensity === 'comfortable';
  const showPreview = previewMode === 'content' || previewMode === 'image';
  const fieldGroups = useMemo(() => splitListFields(fields, groupFieldId), [fields, groupFieldId]);
  const hasTrailing = fieldGroups.trailing.length > 0;
  const minRowHeight = narrow && hasTrailing
    ? comfortable
      ? LIST_ROW_NARROW_HEIGHT + 8
      : LIST_ROW_NARROW_HEIGHT
    : comfortable
      ? LIST_ROW_HEIGHT + 8
      : LIST_ROW_HEIGHT;
  const dnd = useListRowDnd({
    dragHandleRef,
    enabled: reorderable && !readOnly,
    hasSorts,
    onDropRow,
    rowId,
    rowRef,
  });

  useEffect(() => {
    if (bindRowSync && rowId) bindRowSync(rowId);
  }, [bindRowSync, rowId]);

  const opening = openMode === 'center' ? 'center_peek' : openMode === 'side' ? 'side_peek' :
    openMode === 'fullPage' ? 'full_page' : undefined;
  const handleOpenRow = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (dnd.ignoreClickRef.current || isListRowInteractiveTarget(event.target)) return;
      navigateToRow?.(rowId, undefined, opening ? { openPagesIn: opening } : undefined);
    },
    [dnd.ignoreClickRef, navigateToRow, opening, rowId]
  );

  return (
    <>
      <div
        className={cn(
          'group/list-row relative flex w-full min-w-0 items-center',
          rowTint && 'rounded-300',
          dnd.dragging && 'opacity-40'
        )}
        data-layout={layout}
        role={readOnly && readOnlyPresentation ? 'listitem' : undefined}
        data-row-id={rowId}
        data-testid={`list-row-${rowId}`}
        onClick={handleOpenRow}
        ref={rowRef}
        style={{
          contentVisibility: 'auto',
          containIntrinsicSize: `auto ${minRowHeight + (showPreview ? 72 : 0)}px`,
          minHeight: minRowHeight,
          backgroundColor: rowTint,
        }}
      >
        <button
          aria-label={t('grid.row.open', { defaultValue: 'Open row' })}
          className='pointer-events-none absolute inset-y-0 left-10 right-0 rtl:left-0 rtl:right-10 z-10 rounded-300 bg-transparent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-fill-theme-thick'
          data-testid={`list-row-open-${rowId}`}
          onClick={(event) => {
            event.stopPropagation();
            navigateToRow?.(rowId, undefined, opening ? { openPagesIn: opening } : undefined);
          }}
          type='button'
        />
        {readOnly || hideRowActions ? (
          <div aria-hidden className='shrink-0' style={{ width: LIST_ROW_ACTIONS_WIDTH }} />
        ) : (
          <ListRowActions
            dragHandleRef={(element) => {
              dragHandleRef.current = element;
            }}
            groupFieldId={groupFieldId}
            groupId={groupId}
            reorderable={reorderable}
            rowId={rowId}
            rowOrders={rowOrders}
          />
        )}

        {/*
          Desktop content box: 8px padding, 8px radius, height from the 20px
          title row (36px wide, 62px narrow with properties). The hover fill
          follows the whole row, gutter included, like desktop's MouseRegion.
        */}
        <div
          className={cn(
            'flex min-w-0 flex-1 cursor-pointer overflow-hidden rounded-300 p-2',
            'group-focus-within/list-row:bg-fill-content-hover group-hover/list-row:bg-fill-content-hover',
            showPreview || narrow ? 'flex-col items-stretch' : 'items-center',
            comfortable && 'py-3'
          )}
          data-testid={`list-row-content-${rowId}`}
        >
          {/* Wide: intrinsic width (desktop's non-flex title row); narrow: a full line. */}
          <div
            className={cn('flex min-h-5 min-w-0 items-center', narrow || showPreview ? 'w-full' : 'flex-initial')}
            data-testid={`list-row-title-${rowId}`}
          >
            {fieldGroups.leading.length > 0 ? (
              <div className='mr-3 rtl:mr-0 rtl:ml-3 flex h-5 shrink-0 items-center gap-1.5 overflow-hidden'>
                {fieldGroups.leading.map((field) => (
                  <ListPropertyCell field={field} key={field.fieldId} leading rowId={rowId} />
                ))}
              </div>
            ) : null}

            {fieldGroups.primary ? <ListPrimaryField field={fieldGroups.primary} rowId={rowId} /> : null}

            {subItemCount ? (
              <span className='ms-2 shrink-0 rounded border border-border-primary px-1 text-xs text-text-secondary'>
                <span aria-hidden='true'>{displaySubItemCount}</span>
                <span className='sr-only'>
                  {t('grid.subItemInclude.count', {
                    count: subItemCount,
                    displayCount: displaySubItemCount,
                  })}
                </span>
              </span>
            ) : null}
            <ListRowPeekButton rowId={rowId} />
          </div>

          {hasTrailing ? (
            /*
              Desktop's horizontal SingleChildScrollView. `flex-row-reverse`
              with a single child is `reverse: true`: flush right when the
              cells fit, and the initial scroll position shows the right end
              when they overflow. The scrollbar stays hidden on every engine,
              while the container keeps its pointer events for wheel scrolling;
              clicks on it bubble to the row and still open it.
            */
            <div
              className={cn(
                'appflowy-hidden-scroller flex min-w-0 overflow-x-auto overflow-y-hidden [scrollbar-width:none]',
                narrow ? 'mt-1.5 max-w-full' : 'ml-3 rtl:ml-0 rtl:mr-3 flex-1 flex-row-reverse'
              )}
              data-testid={`list-row-trailing-${rowId}`}
            >
              <div className='flex h-5 shrink-0 items-center'>
                {fieldGroups.trailing.map((field) => (
                  <ListPropertyCell field={field} key={field.fieldId} rowId={rowId} />
                ))}
              </div>
            </div>
          ) : null}
          {showPreview ? <ListRowPreview mode={previewMode} rowId={rowId} /> : null}
        </div>

        {readOnly && readOnlyPresentation?.renderRowActions && (
          <div className='relative z-20 shrink-0' onClick={(event) => event.stopPropagation()}>
            {readOnlyPresentation.renderRowActions(rowId)}
          </div>
        )}
        {dnd.closestEdge ? <DropRowIndicator edge={dnd.closestEdge} /> : null}
      </div>
      {dnd.clearSortsDialog}
    </>
  );
}

function ColoredListRow(props: ListRowProps & { colorFieldId: string }) {
  const { field, clock } = useFieldSelector(props.colorFieldId);
  const cell = useCellSelector({ fieldId: props.colorFieldId, rowId: props.rowId });
  const rowLoaded = useIsRowLoaded(props.rowId);
  const rowTint = useMemo(() => {
    void clock;
    if (!field) return undefined;

    const fieldType = Number(field.get(YjsDatabaseKey.type));

    if (fieldType === FieldType.Checkbox) {
      if (!rowLoaded) return undefined;
      const checkedData = cell?.data;
      const empty = checkedData === undefined || checkedData === null || checkedData === '';
      const normalized = typeof checkedData === 'string' ? checkedData.toLowerCase() : checkedData;
      const valid = empty || typeof normalized === 'boolean' || normalized === 0 || normalized === 1 ||
        (typeof normalized === 'string' && ['yes', 'no', 'true', 'false', '1', '0'].includes(normalized));

      if (!valid) return undefined;
      const checked = getChecked(empty ? undefined : normalized as string | number | boolean);
      const color = props.colorUnchecked ? SelectOptionColor.OptionColor5 : SelectOptionColor.OptionColor7;
      const background = checked !== Boolean(props.colorUnchecked) ? boardColumnTint(color)?.background : undefined;

      return background ? `color-mix(in srgb, ${background} 25%, var(--surface-primary))` : undefined;
    }

    if (fieldType !== FieldType.SingleSelect && fieldType !== FieldType.MultiSelect) return undefined;

    const selectedIds = typeof cell?.data === 'string' ? cell.data.split(',').filter(Boolean) : [];

    if (selectedIds.length === 0) return undefined;

    const options = parseSelectOptionTypeOptions(field, fieldType).options ?? [];
    const optionsById = new Map(options.map((option) => [option.id, option] as const));
    const selectedOption = selectedIds.map((id) => optionsById.get(id)).find(Boolean);

    if (!selectedOption || !LIST_ROW_TINT_COLORS.has(selectedOption.color)) return undefined;

    const background = boardColumnTint(selectedOption.color)?.background;

    return background ? `color-mix(in srgb, ${background} 25%, var(--surface-primary))` : undefined;
  }, [cell, clock, field, props.colorUnchecked, rowLoaded]);

  return <ListRowContent {...props} rowTint={rowTint} />;
}

export const ListRow = memo(function ListRow(props: ListRowProps) {
  if (props.colorFieldId) {
    return <ColoredListRow {...props} colorFieldId={props.colorFieldId} />;
  }

  return <ListRowContent {...props} />;
});

export default ListRow;
