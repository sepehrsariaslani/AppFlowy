import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

interface TimelineDateJumpProps {
  anchorDate: Date;
  disabled?: boolean;
  onJump: (date: Date) => void;
}

/** Navigation only: this never edits a row's date or a shared setting. */
export function TimelineDateJump({ anchorDate, disabled, onJump }: TimelineDateJumpProps) {
  const { t } = useTranslation();
  const [monthAtOpen, setMonthAtOpen] = useState<Date | null>(null);
  const label = t('timeline.jumpToDate');

  useEffect(() => {
    if (disabled) setMonthAtOpen(null);
  }, [disabled]);

  return (
    <Popover
      open={Boolean(monthAtOpen) && !disabled}
      onOpenChange={(open) => setMonthAtOpen(open && !disabled ? anchorDate : null)}
    >
      <PopoverTrigger asChild>
        <Button type='button' variant='outline' size='sm' className='h-7 rounded-300 font-medium'
          data-testid='timeline-jump-to-date' disabled={disabled}
        >
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={label} align='end' className='w-auto max-w-[calc(100vw-24px)] p-0'>
        <Calendar mode='single' defaultMonth={monthAtOpen ?? anchorDate} initialFocus
          onSelect={(date) => {
            if (disabled || !date) return;
            setMonthAtOpen(null);
            onJump(date);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
