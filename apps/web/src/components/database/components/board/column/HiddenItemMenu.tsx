import { useId, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { Row, useDatabaseContext, usePrimaryFieldId } from '@/application/database-yjs';
import { CardField } from '@/components/database/components/field/CardField';
import { Button } from '@/components/ui/button';
import { dropdownMenuItemVariants } from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

function HiddenPreviewRow({
  rowId,
  primaryFieldId,
  navigateToRow,
}: {
  rowId: string;
  primaryFieldId: string;
  navigateToRow: ReturnType<typeof useDatabaseContext>['navigateToRow'];
}) {
  const { t } = useTranslation();
  const id = useId();
  const titleId = `${id}-title`;
  const labelId = `${id}-open`;
  const openRow = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    navigateToRow?.(rowId);
  };

  return (
    <div className={cn(dropdownMenuItemVariants({ variant: 'default' }), 'gap-2')}>
      <div
        id={titleId}
        className='min-w-0 flex-1'
        onClick={(e) => {
          // A primary cell can host controls, including the editable row icon.
          if (
            e.target instanceof Element &&
            e.target.closest('button, a, input, [role="button"], [contenteditable="true"]')
          ) {
            return;
          }

          openRow(e);
        }}
      >
        <CardField rowId={rowId} fieldId={primaryFieldId} />
      </div>
      {navigateToRow && (
        <Button
          type='button'
          variant='ghost'
          className='ms-auto h-6 shrink-0 px-2 text-xs'
          aria-labelledby={`${labelId} ${titleId}`}
          onClick={openRow}
        >
          <span id={labelId}>{t('board.column.openPreviewRow')}</span>
        </Button>
      )}
    </div>
  );
}

export function HiddenItemMenu({ children, getRows }: { children: React.ReactNode; getRows: () => Row[] }) {
  const primaryFieldId = usePrimaryFieldId();
  const navigateToRow = useDatabaseContext().navigateToRow;
  const rows = useMemo(() => {
    if (!primaryFieldId) return null;
    return getRows().map((row) => (
      <HiddenPreviewRow key={row.id} rowId={row.id} primaryFieldId={primaryFieldId} navigateToRow={navigateToRow} />
    ));
  }, [getRows, navigateToRow, primaryFieldId]);

  return (
    <Popover>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent>
        <div
          className={
            'appflowy-hidden-scroller flex max-h-[360px] max-w-[320px] flex-col overflow-y-auto overflow-x-hidden p-2'
          }
        >
          {rows}
        </div>
      </PopoverContent>
    </Popover>
  );
}
