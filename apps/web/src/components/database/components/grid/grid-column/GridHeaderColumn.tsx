import { ArrowDown, ArrowUp } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { FieldType, useDatabaseContext, useFieldSelector, useReadOnly } from '@/application/database-yjs';
import { YjsDatabaseKey } from '@/application/types';
import { ReactComponent as AIIndicatorSvg } from '@/assets/icons/database/ai.svg';
import GridFieldMenu from '@/components/database/components/grid/grid-column/GridFieldMenu';
import GridNewProperty from '@/components/database/components/grid/grid-column/GridNewProperty';
import { GridColumnType, RenderColumn } from '@/components/database/components/grid/grid-column/useRenderFields';
import { useGridRowContext } from '@/components/database/components/grid/grid-row/GridRowContext';
import { useGridOptions, useGridStickyHeaderShown } from '@/components/database/grid/useGridContext';
import { isFieldEditingDisabled } from '@/components/database/utils/field-editing';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

import { FieldDisplay } from 'src/components/database/components/field/FieldDisplay';

import { ResizeHandle } from './ResizeHandle';

const DASHBOARD_HEADER_ICON_CLASS = '!h-4 !w-4 shrink-0 text-dash-tool-icon';

function LocalSubtableHeader({ column }: { column: RenderColumn }) {
  const { t } = useTranslation();
  const { localSubtable } = useDatabaseContext();
  const fieldId = column.fieldId || '';
  const fieldName = column.fieldName || '';
  const editing = localSubtable?.editingFieldId === fieldId;
  const cancelBlurRef = useRef(false);
  const [name, setName] = useState(fieldName);

  useEffect(() => {
    setName(fieldName);
  }, [fieldName]);

  if (editing) {
    return (
      <div className='flex h-full w-full items-center px-2'>
        <input
          autoFocus
          aria-label={t('grid.field.editProperty')}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onMouseDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              localSubtable?.updateField(fieldId, name);
              localSubtable?.setEditingFieldId(undefined);
            } else if (event.key === 'Escape') {
              cancelBlurRef.current = true;
              setName(fieldName);
              localSubtable?.setEditingFieldId(undefined);
            }
          }}
          onBlur={() => {
            if (cancelBlurRef.current) {
              cancelBlurRef.current = false;
              return;
            }

            localSubtable?.updateField(fieldId, name);
            localSubtable?.setEditingFieldId(undefined);
          }}
          className='h-7 min-w-0 flex-1 rounded border border-border-theme bg-bg-body px-1 text-sm text-text-primary outline-none'
        />
      </div>
    );
  }

  return (
    <div className='group flex h-full w-full items-center gap-1 px-2 text-sm text-text-secondary'>
      <button
        type='button'
        onClick={(event) => {
          event.stopPropagation();
          if (localSubtable?.canWrite) localSubtable.setEditingFieldId(fieldId);
        }}
        className='min-w-0 flex-1 truncate text-start'
        title={fieldName}
      >
        {fieldName}
      </button>
    </div>
  );
}

export function GridHeaderColumn({
  column,
  rowKey,
  onResizeColumnStart,
}: {
  column: RenderColumn;
  /** The render key of the cell's header row: a grouped grid repeats the header row once per group. */
  rowKey: string;
  onResizeColumnStart?: (fieldId: string, element: HTMLElement) => void;
}) {
  const readOnly = useReadOnly();
  const { readOnlyPresentation } = useDatabaseContext();
  const onSortField = readOnly ? readOnlyPresentation?.onSortField : undefined;
  const sortDirection = onSortField && readOnlyPresentation?.sort?.fieldId === column.fieldId
    ? readOnlyPresentation?.sort?.direction : undefined;
  // A dashboard widget's grid draws its header glyphs as dashboard chrome:
  // 16px in the tool-icon colour, the same as desktop.
  const iconClassName = useGridOptions().headerIcons === 'dashboard' ? DASHBOARD_HEADER_ICON_CLASS : undefined;
  const fieldId = column.fieldId || '';
  const { t } = useTranslation();

  const showStickyHeader = useGridStickyHeaderShown();
  const { isSticky } = useGridRowContext();
  const { field } = useFieldSelector(fieldId);
  const type = Number(field?.get(YjsDatabaseKey.type)) as FieldType;
  const isAIField = [FieldType.Summary, FieldType.Translate].includes(type);
  const isEditingDisabled = isFieldEditingDisabled(type);
  const isNewProperty = column.type === GridColumnType.NewProperty;
  const [menuOpen, setMenuOpen] = useState(false);
  const name = field?.get(YjsDatabaseKey.name);
  const fieldName = typeof name === 'string' ? name : '';
  const tooltipContent = isEditingDisabled ? t('common.desktopOnly') : fieldName;
  // The field menu belongs to the header row in view: the sticky one while it shows, else the grid's own.
  const displayMenu = showStickyHeader === Boolean(isSticky);
  const children = useMemo(() => {
    const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
      if (onSortField && displayMenu) {
        e.stopPropagation();
        onSortField(fieldId);
        return;
      }

      // The other row's copy, focused before a pin or unpin, has no menu to open.
      if (readOnly || !displayMenu) return;

      e.stopPropagation();
      setMenuOpen(true);
    };

    const triggerProps = {
      'data-testid': `grid-field-header-${fieldId}`,
      onClick: handleClick,
      className: 'flex h-full flex-1 items-center overflow-hidden focus-visible:outline-none',
    };
    const triggerContent = (
      <>
        <FieldDisplay
          fieldId={fieldId}
          showRelationDatabaseName
          className={'flex-1 justify-start gap-[10px] overflow-hidden text-start'}
          iconClassName={iconClassName}
        />
        {sortDirection === 'ascending' && <ArrowUp aria-hidden className='size-3 shrink-0 text-icon-secondary' />}
        {sortDirection === 'descending' && <ArrowDown aria-hidden className='size-3 shrink-0 text-icon-secondary' />}
        {isAIField && <AIIndicatorSvg className={'h-5 w-5 text-text-featured'} />}
      </>
    );

    return (
      <div
        style={{
          cursor: readOnly && !onSortField ? 'default' : 'pointer',
        }}
        className={
          'relative flex h-full w-full items-center justify-start gap-[10px] rounded-none px-2 text-sm text-text-secondary hover:bg-fill-content-hover'
        }
      >
        <Tooltip disableHoverableContent delayDuration={500}>
          <TooltipTrigger {...triggerProps}>{triggerContent}</TooltipTrigger>
          <TooltipContent side={'right'}>{tooltipContent}</TooltipContent>
        </Tooltip>

        {onResizeColumnStart && !readOnly && fieldId && (
          <ResizeHandle fieldId={fieldId} onResizeStart={onResizeColumnStart} />
        )}
      </div>
    );
  }, [displayMenu, fieldId, iconClassName, isAIField, onResizeColumnStart, onSortField, readOnly, sortDirection, tooltipContent]);

  if (isNewProperty) {
    return <GridNewProperty rowKey={rowKey} />;
  }

  if (column.localSubtableField) return <LocalSubtableHeader column={column} />;

  // The menu sits beside the content, so moving it between the two header rows
  // as the sticky header pins or unpins mounts or unmounts only the menu.
  return (
    <>
      {children}
      {!readOnly && displayMenu && (
        <GridFieldMenu
          menuOpen={menuOpen}
          setMenuOpen={setMenuOpen}
          fieldId={fieldId}
          rowKey={rowKey}
          isSticky={isSticky}
        />
      )}
    </>
  );
}

export default GridHeaderColumn;
