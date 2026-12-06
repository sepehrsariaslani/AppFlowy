import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { parseSearchDay } from '@/components/app/search/search-calendar';
import { useAppLocale } from '@/i18n/useAppLocale';
import { usesPersianCalendar } from '@/utils/time';
import { Input } from '@/components/ui/input';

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
  const persian = usesPersianCalendar(useAppLocale());
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [typedDate, setTypedDate] = useState('');
  const [error, setError] = useState(false);

  useEffect(() => {
    if (disabled) setMonthAtOpen(null);
  }, [disabled]);

  const clearInput = () => {
    setTypedDate('');
    setError(false);
  };

  useEffect(() => {
    setTypedDate('');
    setError(false);
  }, [persian]);

  const jump = (date: Date) => {
    if (disabled) return;
    setMonthAtOpen(null);
    onJump(date);
  };

  return (
    <Popover
      open={Boolean(monthAtOpen) && !disabled}
      onOpenChange={(open) => {
        clearInput();
        setMonthAtOpen(open && !disabled ? anchorDate : null);
      }}
    >
      <PopoverTrigger asChild>
        <Button type='button' variant='outline' size='sm' className='h-7 rounded-300 font-medium'
          data-testid='timeline-jump-to-date' disabled={disabled}
        >
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={label} align='end' className='w-auto max-w-[calc(100vw-24px)] p-0'>
        <form className='border-b border-border-primary px-3 py-2' onSubmit={(event) => {
          event.preventDefault();
          if (disabled) return;
          const date = parseSearchDay(typedDate, persian ? 'persian' : 'gregory');

          if (date) jump(date);
          else {
            setError(true);
            inputRef.current?.focus();
          }
        }}>
          <label htmlFor={inputId} className='mb-1 block text-sm font-medium text-text-primary'>
            {t(persian ? 'timeline.jumpDatePersian' : 'timeline.jumpDateGregorian')}
          </label>
          <div className='flex min-w-0 items-center gap-2'>
            <Input
              ref={inputRef}
              id={inputId}
              dir='ltr'
              autoComplete='off'
              maxLength={10}
              value={typedDate}
              placeholder={persian ? '۱۴۰۴/۰۱/۰۱' : '2025-03-21'}
              className='h-8 min-w-0'
              aria-invalid={error || undefined}
              aria-describedby={`${inputId}-hint${error ? ` ${inputId}-error` : ''}`}
              onChange={(event) => {
                setTypedDate(event.target.value);
                setError(false);
              }}
            />
            <Button type='submit' size='sm' className='h-8 shrink-0'>{t('timeline.jumpDateApply')}</Button>
          </div>
          <span id={`${inputId}-hint`} className='sr-only'>{t('timeline.jumpDateFormat')}</span>
          {error && <p id={`${inputId}-error`} role='alert' className='mt-1 text-sm text-text-error'>
            {t('timeline.jumpDateInvalid')}
          </p>}
        </form>
        <Calendar mode='single' defaultMonth={monthAtOpen ?? anchorDate}
          onSelect={(date) => { if (date) jump(date); }}
        />
      </PopoverContent>
    </Popover>
  );
}
