import { PlusIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ReactComponent as AddPageIcon } from '@/assets/icons/add_to_page.svg';
import { ReactComponent as ChevronRight } from '@/assets/icons/toggle_list.svg';
import PageIcon from '@/components/chat/components/view/page-icon';
import { View } from '@/components/chat/types';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export function ViewItem({ view, children, onCreateViewWithContent, onInsertContentToView }: {
  view: View;
  children?: React.ReactNode;
  onCreateViewWithContent: (parentViewId: string) => void;
  onInsertContentToView: (viewId: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const childrenId = useId();
  const { t } = useTranslation();
  const name = view.name || t('chat.view.placeholder');
  const expandable = view.children.length > 0;

  return (
    <div className='min-w-0'>
      <div className='group flex min-w-0 items-center justify-between gap-2 rounded-lg px-1 text-sm hover:bg-muted'>
        {expandable ? (
          <button type='button' className='flex min-h-10 min-w-0 flex-1 items-center gap-1 rounded text-start focus-visible:outline focus-visible:outline-2'
            aria-expanded={expanded} aria-controls={childrenId} onClick={() => setExpanded((open) => !open)}>
            <ChevronRight aria-hidden className={cn('h-4 w-4 shrink-0 rtl:rotate-180', expanded && 'rotate-90 rtl:rotate-90')} />
            <PageIcon view={view} />
            <bdi className='truncate'>{name}</bdi>
          </button>
        ) : (
          <div className='flex min-h-10 min-w-0 flex-1 items-center gap-1 ps-4'>
            <PageIcon view={view} />
            <bdi className='truncate'>{name}</bdi>
          </div>
        )}
        <TooltipProvider>
          <div className='flex shrink-0 gap-1'>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button type='button' variant='ghost' size='icon' className='h-10 w-10 sm:h-8 sm:w-8'
                  aria-label={t('chat.addMessageToPage.appendIn', { name })}
                  onClick={() => onInsertContentToView(view.view_id)}>
                  <AddPageIcon aria-hidden className='h-5 w-5' />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t('chat.button.addToPage')}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button type='button' variant='ghost' size='icon' className='h-10 w-10 sm:h-8 sm:w-8'
                  aria-label={t('chat.addMessageToPage.createUnder', { name })}
                  onClick={() => onCreateViewWithContent(view.view_id)}>
                  <PlusIcon aria-hidden className='h-5 w-5' />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t('chat.addMessageToPage.createNewPage')}</TooltipContent>
            </Tooltip>
          </div>
        </TooltipProvider>
      </div>
      {expandable && <div id={childrenId} hidden={!expanded}>{expanded ? children : null}</div>}
    </div>
  );
}
