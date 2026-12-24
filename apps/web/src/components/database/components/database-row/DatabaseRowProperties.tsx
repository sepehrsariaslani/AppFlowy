import { useCallback, useMemo, useState } from 'react';
import { Ellipsis } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { isAIFieldType, useDatabaseContext, useDatabaseSelector, usePrimaryFieldId, usePropertiesSelector, useReadOnly } from '@/application/database-yjs';
import { useReorderColumnDispatch } from '@/application/database-yjs/dispatch';
import { getRelatedSubtableSnapshot } from '@/application/database-yjs/related-subtables';
import { orderRowPageProperties } from '@/application/database-yjs/row-page-layout';
import { useAIEnabled } from '@/components/app/app.hooks';
import { DatabaseRowDependencies } from '@/components/database/components/database-row/DatabaseRowDependencies';
import RowNewProperty from '@/components/database/components/database-row/RowNewProperty';
import RowProperty from '@/components/database/components/database-row/RowProperty';
import RowRelatedSubtables from '@/components/database/components/database-row/RowRelatedSubtables';
import RowSwitchFieldsHidden from '@/components/database/components/database-row/RowSwitchFieldsHidden';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DragContext, useDragContextValue } from '@/components/database/components/drag-and-drop/useDragContext';
import { getScrollParent } from '@/components/global-comment/utils';
import { cn } from '@/lib/utils';

export function DatabaseRowProperties({
  rowId,
  templateStyle = false,
  fieldIds,
  excludedFieldIds,
  showAuxiliary = true,
  relatedSubtableFieldIds,
  displayMode = 'horizontal',
}: {
  rowId: string;
  templateStyle?: boolean;
  fieldIds?: string[];
  excludedFieldIds?: string[];
  showAuxiliary?: boolean;
  relatedSubtableFieldIds?: string[];
  displayMode?: 'list' | 'cards' | 'horizontal';
}) {
  const { t } = useTranslation();
  const primaryFieldId = usePrimaryFieldId();
  const [isFilterHidden, setIsFilterHidden] = useState(true);
  const [activePropertyId, setActivePropertyId] = useState<string | null>(null);
  const aiEnabled = useAIEnabled();
  const context = useDatabaseContext();
  const subtableSnapshot = useDatabaseSelector(getRelatedSubtableSnapshot);
  const subtableIds = useMemo(() => new Set<string>(JSON.parse(subtableSnapshot)), [subtableSnapshot]);
  const showSubtablesInContent = !templateStyle && context.dataSource?.type !== 'history' &&
    !context.templateEditingRowId && !context.isDashboardWidget && Boolean(context.workspaceId && context.getViewIdFromDatabaseId);

  const { properties, hiddenProperties } = usePropertiesSelector(isFilterHidden);
  const fields = useMemo(() => {
    const assigned = new Set(fieldIds);
    const excluded = new Set(excludedFieldIds);
    const availableProperties = fieldIds ? [...properties, ...hiddenProperties] : properties;

    const selectedProperties = availableProperties.filter(
      (column) =>
        column.id !== primaryFieldId &&
        (!showSubtablesInContent || !subtableIds.has(column.id)) &&
        (aiEnabled || !isAIFieldType(column.type)) &&
        (fieldIds ? assigned.has(column.id) : !excluded.has(column.id))
    );

    return orderRowPageProperties(selectedProperties, fieldIds);
  }, [aiEnabled, excludedFieldIds, fieldIds, hiddenProperties, properties, primaryFieldId, showSubtablesInContent, subtableIds]);
  const visibleHiddenProperties = useMemo(() => {
    return hiddenProperties.filter((column) => aiEnabled || !isAIFieldType(column.type));
  }, [aiEnabled, hiddenProperties]);
  const readOnly = useReadOnly();

  const dragData = useMemo(() => {
    return fields.map((field) => ({ id: field.id }));
  }, [fields]);

  const [dom, setDom] = useState<HTMLElement | null>(null);
  const recorderColumn = useReorderColumnDispatch();
  const onReorder = useCallback(
    ({
      oldData,
      newData,
      startIndex,
      finishIndex,
    }: {
      oldData: {
        id: string;
      }[];
      newData: {
        id: string;
      }[];
      startIndex: number;
      finishIndex: number;
    }) => {
      const optionId = oldData[startIndex].id;

      if (!optionId) {
        throw new Error('No optionId provided');
      }

      const beforeId = newData[finishIndex - 1]?.id;

      recorderColumn(optionId, beforeId);
    },
    [recorderColumn]
  );

  const container = useMemo(() => {
    return (dom?.closest('.appflowy-scroll-container') as HTMLDivElement) || (getScrollParent(dom) as HTMLDivElement);
  }, [dom]);

  const dragContentValue = useDragContextValue({
    enabled: !readOnly && displayMode === 'list' && fieldIds === undefined,
    data: dragData,
    reorderAction: onReorder,
    container,
  });

  return (
    <DragContext.Provider value={dragContentValue}>
      <div
        ref={setDom}
        data-read-only={readOnly}
        className={cn(
          displayMode === 'cards'
            ? 'row-properties grid w-full grid-cols-1 gap-2 py-2 sm:grid-cols-2 lg:grid-cols-3'
            : displayMode === 'horizontal'
              ? 'row-properties flex w-full flex-wrap items-start gap-x-5 gap-y-3 py-2'
              : 'row-properties flex w-full flex-col py-2',
          readOnly
            ? 'px-[var(--row-page-inset,96px)] max-sm:px-6'
            : 'px-[max(8px,calc(var(--row-page-inset,96px)-26px))] max-sm:px-2',
          templateStyle && 'px-0 py-0'
        )}
      >
        {showAuxiliary && !templateStyle && (
          <div className={displayMode === 'cards' ? 'col-span-full' : displayMode === 'horizontal' ? 'w-full' : undefined}>
            <DatabaseRowDependencies rowId={rowId} />
          </div>
        )}
        {fields.map((field) => {
          const property = (
            <RowProperty
              key={field.id}
              rowId={rowId}
              fieldId={field.id}
              isActive={activePropertyId === field.id}
              setActivePropertyId={setActivePropertyId}
              templateStyle={templateStyle}
              displayMode={displayMode}
            />
          );

          return displayMode === 'cards' ? (
            <div key={field.id} className='min-w-0 rounded-400 border border-border-primary p-2'>
              {property}
            </div>
          ) : (
            property
          );
        })}
        {showAuxiliary && !templateStyle && (
          <div className={displayMode === 'cards' ? 'col-span-full' : displayMode === 'horizontal' ? 'w-full' : undefined}>
            <RowRelatedSubtables rowId={rowId} fieldIds={relatedSubtableFieldIds} />
          </div>
        )}
        {showAuxiliary && !templateStyle && displayMode === 'horizontal' && (
          <div className='w-full'>
            <Popover>
              <PopoverTrigger asChild>
                <Button type='button' variant='ghost' size='sm' aria-label={t('grid.row.moreProperties')} className='text-text-secondary'>
                  <Ellipsis aria-hidden className='size-4' />
                  <span>{t('grid.row.moreProperties')}</span>
                  {visibleHiddenProperties.length > 0 && <span className='text-xs'>({visibleHiddenProperties.length})</span>}
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align='end'
                side='bottom'
                className='max-h-[min(70vh,560px)] w-[min(28rem,calc(100vw-2rem))] overflow-y-auto p-3'
              >
                <div className='flex flex-col gap-1'>
                  {visibleHiddenProperties.map((field) => (
                    <RowProperty
                      key={field.id}
                      rowId={rowId}
                      fieldId={field.id}
                      isActive={activePropertyId === field.id}
                      setActivePropertyId={setActivePropertyId}
                      templateStyle={templateStyle}
                      displayMode='list'
                    />
                  ))}
                  {visibleHiddenProperties.length === 0 && (
                    <p className='px-2 py-3 text-sm text-text-secondary'>{t('grid.row.noHiddenProperties')}</p>
                  )}
                  {!readOnly && <RowNewProperty setActivePropertyId={setActivePropertyId} />}
                </div>
              </PopoverContent>
            </Popover>
          </div>
        )}
        {showAuxiliary && !readOnly && displayMode !== 'horizontal' && (
          <div className={displayMode === 'cards' ? 'col-span-full' : undefined}>
            <RowSwitchFieldsHidden
              hideCount={visibleHiddenProperties.length}
              isFilterHidden={isFilterHidden}
              templateStyle={templateStyle}
              onToggleSwitchFieldsHidden={() => {
                setIsFilterHidden((prev) => !prev);
              }}
            />
            {!templateStyle ? <RowNewProperty setActivePropertyId={setActivePropertyId} /> : null}
          </div>
        )}
      </div>
    </DragContext.Provider>
  );
}

export default DatabaseRowProperties;
