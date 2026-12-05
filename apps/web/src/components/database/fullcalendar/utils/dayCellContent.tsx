import { cn } from '@/lib/utils';
import { formatDateForLocale, getPersianDateParts, usesPersianCalendar } from '@/utils/time';

interface DayCellContentArgs {
  date: Date;
  dayNumberText: string;
  isToday: boolean;
  isPopover?: boolean;
  appLocale?: string;
}

export const dayCellContent = (args: DayCellContentArgs) => {
  const isToday = args.isToday;
  const date = args.date;
  const appLocale = args.appLocale;
  const isPersianCalendar = usesPersianCalendar(appLocale);
  const dateParts = isPersianCalendar ? getPersianDateParts(date) : undefined;
  const monthName = formatDateForLocale(date, 'MMM', appLocale);
  const isMonthStart = dateParts ? dateParts.day === 1 : date.getDate() === 1;
  const formattedDayNumber = formatDateForLocale(date, 'D', appLocale);
  const { isPopover = false } = args;

  if (!args.dayNumberText) return null;
  
  return (
    <div className='flex items-center gap-1'>
      {isMonthStart || isPopover ? monthName : null}
      <span
        className={cn(
          isToday
            ? 'flex h-5 w-5 items-center justify-center rounded-200 bg-other-colors-filled-today text-text-inverse'
            : ''
        )}
      >
        {formattedDayNumber || args.dayNumberText}
      </span>
    </div>
  );
};
