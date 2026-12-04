import { format } from 'date-fns';
import * as React from 'react';
import { DayPicker } from 'react-day-picker';
import type { DateRange, Matcher } from 'react-day-picker';
import { useTranslation } from 'react-i18next';

import { ReactComponent as ChevronLeft } from '@/assets/icons/alt_arrow_left.svg';
import { ReactComponent as ChevronRight } from '@/assets/icons/alt_arrow_right.svg';
import { buttonVariants } from '@/components/ui/button';
import { useAppLocale } from '@/i18n/useAppLocale';
import { cn } from '@/lib/utils';
import { formatDateForLocale, getPersianDateParts, usesPersianCalendar } from '@/utils/time';

import { changeJalaliMonth, getJalaliCalendarDays, getJalaliWeekdayLabels } from './jalali-calendar';

type PersianCalendarProps = {
  mode?: 'single' | 'range' | 'multiple';
  selected?: Date | DateRange | Date[];
  onSelect?: (selection: Date | DateRange | Date[] | undefined) => void;
  disabled?: Matcher | Matcher[];
  required?: boolean;
  month?: Date;
  defaultMonth?: Date;
  onMonthChange?: (month: Date) => void;
  weekStartsOn?: number;
  initialFocus?: boolean;
  showOutsideDays?: boolean;
};

function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function sameDay(left?: Date, right?: Date) {
  return Boolean(
    left &&
      right &&
      left.getFullYear() === right.getFullYear() &&
      left.getMonth() === right.getMonth() &&
      left.getDate() === right.getDate()
  );
}

function matchesDisabledDate(date: Date, matcher: Matcher | Matcher[] | undefined): boolean {
  if (!matcher) return false;
  const matchers = Array.isArray(matcher) ? matcher : [matcher];

  return matchers.some((item) => {
    if (item instanceof Date) return sameDay(date, item);
    if (typeof item === 'function') return item(date);
    if (!item || typeof item !== 'object') return false;

    const value = item as Record<string, unknown>;

    if (Array.isArray(value.dayOfWeek) && value.dayOfWeek.includes(date.getDay())) return true;
    if (value.before instanceof Date && date < value.before && !sameDay(date, value.before)) return true;
    if (value.after instanceof Date && date > value.after && !sameDay(date, value.after)) return true;
    if (value.from instanceof Date && value.to instanceof Date && date >= value.from && date <= value.to) return true;
    return false;
  });
}

function PersianCalendar({
  className,
  classNames,
  showOutsideDays = true,
  ...props
}: React.ComponentProps<typeof DayPicker>) {
  const locale = useAppLocale();
  const { t } = useTranslation();
  const data = props as unknown as PersianCalendarProps;
  const weekStartsOn = data.weekStartsOn ?? 6;
  const [uncontrolledMonth, setUncontrolledMonth] = React.useState(() => data.month ?? data.defaultMonth ?? new Date());
  const controlledMonth = data.month;
  const visibleMonth = controlledMonth ?? uncontrolledMonth;
  const rootRef = React.useRef<HTMLDivElement>(null);
  const pendingFocus = React.useRef(false);
  const selectedDate = data.mode === 'single' && data.selected instanceof Date ? data.selected : undefined;
  const selectedRange = data.mode === 'range' ? (data.selected as DateRange | undefined) : undefined;
  const [focusedDate, setFocusedDate] = React.useState(() => selectedDate ?? selectedRange?.from ?? visibleMonth);
  const initialFocus = React.useRef(Boolean(data.initialFocus));
  const initialFocusDate = React.useRef(focusedDate);

  React.useEffect(() => {
    if (controlledMonth) setUncontrolledMonth(controlledMonth);
  }, [controlledMonth]);

  React.useEffect(() => {
    const nextFocused = selectedDate ?? selectedRange?.from;

    if (nextFocused) setFocusedDate(nextFocused);
  }, [selectedDate, selectedRange?.from]);

  React.useEffect(() => {
    if (pendingFocus.current) {
      rootRef.current?.querySelector<HTMLButtonElement>(`[data-calendar-date="${localDateKey(focusedDate)}"]`)?.focus();
      pendingFocus.current = false;
    }
  }, [focusedDate, visibleMonth]);

  React.useEffect(() => {
    if (initialFocus.current) {
      rootRef.current?.querySelector<HTMLButtonElement>(`[data-calendar-date="${localDateKey(initialFocusDate.current)}"]`)?.focus();
    }
  }, []);

  const days = React.useMemo(() => getJalaliCalendarDays(visibleMonth, weekStartsOn), [visibleMonth, weekStartsOn]);
  const weekdays = React.useMemo(() => getJalaliWeekdayLabels(locale, weekStartsOn), [locale, weekStartsOn]);
  const numberFormatter = React.useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const isPersianRTL = locale.startsWith('fa');

  const setMonth = (nextMonth: Date) => {
    if (!controlledMonth) setUncontrolledMonth(nextMonth);
    data.onMonthChange?.(nextMonth);
  };

  const selectDay = (date: Date) => {
    setFocusedDate(date);
    if (data.mode === 'range') {
      const current = selectedRange;

      if (!current?.from || current.to || date < current.from) {
        data.onSelect?.({ from: date });
      } else {
        data.onSelect?.({ from: current.from, to: date });
      }
    } else if (data.mode === 'single') {
      data.onSelect?.(!data.required && sameDay(date, selectedDate) ? undefined : date);
    }

    const targetParts = getPersianDateParts(date);
    const monthParts = getPersianDateParts(visibleMonth);

    if (targetParts.year !== monthParts.year || targetParts.month !== monthParts.month) setMonth(date);
  };

  const handleDayKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, date: Date) => {
    const dayOffsets: Record<string, number> = { ArrowLeft: isPersianRTL ? 1 : -1, ArrowRight: isPersianRTL ? -1 : 1, ArrowUp: -7, ArrowDown: 7 };

    if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      const nextMonth = changeJalaliMonth(date, event.key === 'PageUp' ? -1 : 1);

      pendingFocus.current = true;
      setFocusedDate(nextMonth);
      setMonth(nextMonth);
      return;
    }

    const offset = dayOffsets[event.key];

    if (offset === undefined) return;
    event.preventDefault();
    const nextDate = new Date(date);

    nextDate.setDate(nextDate.getDate() + offset);
    pendingFocus.current = true;
    setFocusedDate(nextDate);
    const targetParts = getPersianDateParts(nextDate);
    const monthParts = getPersianDateParts(visibleMonth);

    if (targetParts.year !== monthParts.year || targetParts.month !== monthParts.month) setMonth(nextDate);
  };

  const rangeStart = selectedRange?.from;
  const rangeEnd = selectedRange?.to;

  return (
    <div
      ref={rootRef}
      dir={isPersianRTL ? 'rtl' : 'ltr'}
      className={cn('p-2', className, classNames?.root)}
      data-testid='jalali-calendar'
    >
      <div className={cn('mb-3 flex items-center justify-between gap-2', classNames?.caption)}>
        <button
          type='button'
          aria-label={t('calendar.navigation.previousMonth')}
          title={t('calendar.navigation.previousMonth')}
          className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'h-8 w-8', classNames?.nav_button)}
          onClick={() => setMonth(changeJalaliMonth(visibleMonth, -1))}
        >
          {isPersianRTL ? <ChevronRight className='h-5 w-5' /> : <ChevronLeft className='h-5 w-5' />}
        </button>
        <div className={cn('text-sm font-medium text-text-primary', classNames?.caption_label)} aria-live='polite'>
          {formatDateForLocale(visibleMonth, 'MMMM YYYY', locale)}
        </div>
        <button
          type='button'
          aria-label={t('calendar.navigation.nextMonth')}
          title={t('calendar.navigation.nextMonth')}
          className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'h-8 w-8', classNames?.nav_button)}
          onClick={() => setMonth(changeJalaliMonth(visibleMonth, 1))}
        >
          {isPersianRTL ? <ChevronLeft className='h-5 w-5' /> : <ChevronRight className='h-5 w-5' />}
        </button>
      </div>
      <table className={cn('w-full border-collapse', classNames?.table)} role='grid' aria-label={formatDateForLocale(visibleMonth, 'MMMM YYYY', locale)}>
        <thead>
          <tr className={cn('flex gap-1', classNames?.head_row)}>
            {weekdays.map((weekday, index) => (
              <th key={`${weekday}-${index}`} scope='col' className={cn('w-7 text-center text-xs font-medium text-text-secondary', classNames?.head_cell)}>
                {weekday}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: Math.ceil(days.length / 7) }, (_, row) => (
            <tr key={row} className={cn('mt-2 flex w-full', classNames?.row)}>
          {days.slice(row * 7, row * 7 + 7).map(({ date, day, outside }) => {
                const disabled = matchesDisabledDate(date, data.disabled);
                const isSelected = data.mode === 'single' && sameDay(date, selectedDate);
                const isRangeStart = data.mode === 'range' && sameDay(date, rangeStart);
                const isRangeEnd = data.mode === 'range' && sameDay(date, rangeEnd);
                const isRangeMiddle = Boolean(rangeStart && rangeEnd && date > rangeStart && date < rangeEnd);
                const isRangeSelected = isRangeStart || isRangeEnd || isRangeMiddle;
                const isToday = sameDay(date, new Date());
                const dateLabel = formatDateForLocale(date, 'dddd, MMMM D, YYYY', locale);

                if (outside && !showOutsideDays) {
                  return <td key={localDateKey(date)} className='w-8' aria-hidden='true' />;
                }

                return (
                  <td
                    key={localDateKey(date)}
                    role='gridcell'
                    aria-selected={isSelected || isRangeSelected || undefined}
                    className={cn(
                      'relative w-8 px-0.5 py-0 text-center text-sm',
                      isRangeSelected && 'bg-fill-theme-select',
                      isRangeStart && 'rounded-s-full',
                      isRangeEnd && 'rounded-e-full',
                      classNames?.cell
                    )}
                  >
                    <button
                      type='button'
                      data-calendar-date={localDateKey(date)}
                      aria-label={dateLabel}
                      aria-selected={isSelected || isRangeSelected || undefined}
                      title={dateLabel}
                      disabled={disabled}
                      tabIndex={sameDay(date, focusedDate) ? 0 : -1}
                      className={cn(
                        buttonVariants({ variant: 'ghost', size: 'icon' }),
                        'h-7 w-7 rounded-full p-0 aria-selected:bg-fill-theme-thick aria-selected:text-text-on-fill',
                        outside && 'text-text-tertiary',
                        isToday && !isSelected && !isRangeSelected && 'border border-border-theme-thick',
                        disabled && 'cursor-not-allowed text-text-tertiary opacity-50',
                        (isSelected || isRangeSelected) && classNames?.day_selected,
                        classNames?.day
                      )}
                      onClick={() => selectDay(date)}
                      onFocus={() => setFocusedDate(date)}
                      onKeyDown={(event) => handleDayKeyDown(event, date)}
                    >
                      {numberFormatter.format(day)}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Calendar({ className, classNames, showOutsideDays = true, ...props }: React.ComponentProps<typeof DayPicker>) {
  const locale = useAppLocale();
  const isPersianCalendar = usesPersianCalendar(locale);
  const mode = (props as { mode?: string }).mode;

  if (isPersianCalendar && (mode === 'single' || mode === 'range')) {
    return <PersianCalendar className={className} classNames={classNames} showOutsideDays={showOutsideDays} {...props} />;
  }

  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn('p-2', className)}
      classNames={{
        months: 'flex flex-col sm:flex-row gap-2',
        month: 'flex flex-col gap-4',
        caption: 'flex px-1 justify-between relative items-center w-full',
        caption_label: 'text-sm font-medium text-text-primary',
        nav: 'flex items-center gap-1',
        nav_button: cn(buttonVariants({ variant: 'ghost', size: 'icon' })),
        table: 'w-full border-collapse',
        head_row: 'flex gap-1',
        head_cell: 'text-text-secondary w-7 text-center font-medium text-xs',
        row: 'flex w-full mt-2',
        cell: cn(
          'relative py-0 text-center px-0.5 text-sm focus-within:relative focus-within:z-20 [&:has([aria-selected])]:bg-fill-theme-select [&:has([aria-selected].day-range-end)]:rounded-r-full',
          props.mode === 'range'
            ? '[&:has(>.day-range-end.day-range-start)]:bg-transparent [&:has(>.day-range-end)]:rounded-r-full [&:has(>.day-range-start)]:rounded-l-full first:[&:has([aria-selected])]:rounded-l-none last:[&:has([aria-selected])]:rounded-r-none'
            : '[&:has([aria-selected])]:rounded-full [&:has([aria-selected])]:bg-transparent'
        ),
        day: cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'aria-selected:bg-fill-theme-thick aria-selected:text-text-on-fill rounded-full cursor-pointer'),
        day_range_start: 'day-range-start aria-selected:bg-fill-theme-thick aria-selected:text-text-on-fill',
        day_range_end: 'day-range-end aria-selected:bg-fill-theme-thick aria-selected:text-text-on-fill',
        day_selected: 'bg-surface-primary text-text-primary hover:bg-surface-primary-hover focus:bg-surface-primary focus:text-text-primary',
        day_today: 'bg-transparent border border-border-theme-thick text-text-primary',
        day_outside: 'day-outside text-text-tertiary aria-selected:text-text-on-fill',
        day_disabled: 'text-text-tertiary',
        day_range_middle: 'aria-selected:bg-transparent aria-selected:text-text-primary',
        day_hidden: 'invisible',
        ...classNames,
      }}
      components={{
        IconLeft: ({ className, ...props }) => <ChevronLeft className={cn('w-5 h-5', className)} {...props} />,
        IconRight: ({ className, ...props }) => <ChevronRight className={cn('w-5 h-5', className)} {...props} />,
      }}
      formatters={{
        formatWeekdayName: (date) => format(date, 'EEE'),
      }}
      {...props}
    />
  );
}

export { Calendar };
