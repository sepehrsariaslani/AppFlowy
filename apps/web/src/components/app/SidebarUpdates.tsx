import { CircleHelp } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAppLocale } from '@/i18n/useAppLocale';
import { formatDateForLocale } from '@/utils/time';

// Curated, shipped changes. Add entries when a release containing them is made.
const updates = [
  { id: 'timelineBulk', date: '2026-12-05' },
  { id: 'calendarBulk', date: '2026-12-05' },
  { id: 'gridBulk', date: '2026-12-05' },
] as const;

export function SidebarUpdates() {
  const { t } = useTranslation();
  const locale = useAppLocale();

  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button type='button' aria-label={t('questionBubble.whatsNew')} className='flex h-8 w-8 items-center justify-center rounded-md text-icon-secondary hover:bg-fill-content-hover hover:text-icon-primary'>
              <CircleHelp className='h-5 w-5' aria-hidden='true' />
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>{t('questionBubble.whatsNew')}</TooltipContent>
      </Tooltip>
      <PopoverContent side='top' align='end' sideOffset={8} collisionPadding={8} className='w-[min(320px,calc(100vw-16px))] p-3'>
        <h2 className='text-sm font-medium text-text-primary'>{t('questionBubble.whatsNew')}</h2>
        <p className='mt-1 text-xs text-text-secondary'>{t('questionBubble.updates.hint')}</p>
        <ol className='mt-3 flex max-h-[min(320px,50dvh)] flex-col gap-3 overflow-y-auto'>
          {updates.map((update) => (
            <li key={update.id} className='flex flex-col gap-1 border-s-2 border-border-primary ps-3'>
              <span className='text-sm text-text-primary'>{t(`questionBubble.updates.${update.id}`)}</span>
              <time className='text-xs text-text-secondary' dateTime={update.date}>
                {formatDateForLocale(new Date(`${update.date}T12:00:00`), 'D MMMM YYYY', locale)}
              </time>
            </li>
          ))}
        </ol>
      </PopoverContent>
    </Popover>
  );
}
