import { useCallback, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Row } from '@/application/database-yjs';
import { useSetBoardColumnRenderedDispatch } from '@/application/database-yjs/dispatch';
import { ReactComponent as HideIcon } from '@/assets/icons/hide.svg';
import { ReactComponent as ShowIcon } from '@/assets/icons/show.svg';
import { useRenderColumn } from '@/components/database/components/board/column/useRenderColumn';
import DragItem from '@/components/database/components/drag-and-drop/DragItem';
import { Button } from '@/components/ui/button';
import { dropdownMenuItemVariants } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

import { HiddenItemMenu } from './HiddenItemMenu';

function HiddenColumnItem({
  id,
  fieldId,
  getRows: getRowsProp,
  groupId,
  isShownOnBoard,
  automaticallyHidden,
}: {
  id: string;
  fieldId: string;
  getRows: (id: string) => Row[];
  groupId: string;
  isShownOnBoard: boolean;
  automaticallyHidden: boolean;
}) {
  const { t } = useTranslation();
  const { header } = useRenderColumn(id, fieldId);
  const previewLabelId = useId();
  const groupNameId = useId();
  const getRows = useCallback(() => {
    return getRowsProp(id);
  }, [getRowsProp, id]);
  const count = useMemo(() => {
    return getRows().length;
  }, [getRows]);

  const [hover, setHover] = useState(false);
  const setColumnRendered = useSetBoardColumnRenderedDispatch(groupId, fieldId);

  return (
    <div
      data-testid={'board-hidden-group'}
      data-hidden-column-id={id}
      onMouseEnter={() => {
        setHover(true);
      }}
      onMouseLeave={() => {
        setHover(false);
      }}
      className={cn(dropdownMenuItemVariants({ variant: 'default' }))}
    >
      <DragItem id={id}>
        <div className='flex w-full min-w-0 items-center gap-1.5'>
          <div className='relative flex min-w-0 flex-1 items-center gap-1.5'>
            <div id={groupNameId} data-testid='board-hidden-group-name' className='w-auto max-w-[150px] overflow-hidden'>
              {header}
            </div>
            <span className='text-xs text-text-secondary'>{count}</span>
            <HiddenItemMenu getRows={getRows}>
              <button
                type='button'
                data-testid='board-hidden-group-preview'
                aria-labelledby={`${previewLabelId} ${groupNameId}`}
                className='absolute inset-0 w-full cursor-pointer rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-border-theme-thick'
              >
                <span id={previewLabelId} className='sr-only'>{t('board.column.previewHiddenGroup')}</span>
              </button>
            </HiddenItemMenu>
          </div>

          <Button
            data-testid={isShownOnBoard ? 'board-hidden-group-hide' : 'board-hidden-group-show'}
            aria-label={isShownOnBoard ? t('board.column.hideColumn') : t('board.mobile.showGroup')}
            className={cn('ms-auto shrink-0 focus-visible:opacity-100', hover ? 'opacity-100' : 'opacity-0')}
            size='icon'
            variant='ghost'
            onClick={(e) => {
              e.stopPropagation();
              const shouldShow = !isShownOnBoard;

              setColumnRendered(id, shouldShow, automaticallyHidden);
            }}
          >
            {/* Desktop HiddenGroupCard: a 16px hide/show eye inside the 20px icon button. */}
            {isShownOnBoard ? <HideIcon className='h-4 w-4' /> : <ShowIcon className='h-4 w-4' />}
          </Button>
        </div>
      </DragItem>
    </div>
  );
}

export default HiddenColumnItem;
