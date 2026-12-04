import { format, isValid, parse, setHours, setMinutes, setSeconds } from 'date-fns';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { baseInputStyles, inputVariants } from '@/components/ui/search-input';
import { Separator } from '@/components/ui/separator';
import { useAppLocale } from '@/i18n/useAppLocale';
import { cn } from '@/lib/utils';
import { Log } from '@/utils/log';
import { formatDateForLocale, usesPersianCalendar } from '@/utils/time';

import { parseSearchDay } from '@/components/app/search/search-calendar';

function parsePersianDateInput(value: string, dateFormat: string, locale: string): Date | undefined {
  const parsed = parseSearchDay(value, 'persian');

  if (parsed) return parsed;

  const ascii = value.replace(/[۰-۹٠-٩]/g, (digit) => String(digit.charCodeAt(0) - (digit.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660)));
  const numbers = ascii.match(/\d+/g)?.map(Number) ?? [];
  const yearIndex = numbers.findIndex((number) => number >= 1000);
  const year = numbers[yearIndex];

  if (!year) return undefined;

  const inputLower = ascii.toLocaleLowerCase(locale);

  for (let month = 1; month <= 12; month += 1) {
    const monthStart = parseSearchDay(`${year}/${month}/1`, 'persian');

    if (!monthStart) continue;
    const names = ['MMMM', 'MMM'].map((format) => formatDateForLocale(monthStart, format, locale).toLocaleLowerCase(locale));

    if (names.some((name) => name && inputLower.includes(name))) {
      const day = numbers.find((number, index) => index !== yearIndex && number >= 1 && number <= 31);

      return day ? parseSearchDay(`${year}/${month}/${day}`, 'persian') : undefined;
    }
  }

  const otherNumbers = numbers.filter((_, index) => index !== yearIndex);

  if (otherNumbers.length !== 2) return undefined;

  for (const [month, day] of [otherNumbers, [...otherNumbers].reverse()]) {
    const candidate = parseSearchDay(`${year}/${month}/${day}`, 'persian');

    if (!candidate) continue;
    const displayedNumbers = formatDateForLocale(candidate, dateFormat, locale).match(/\d+/g)?.map(Number) ?? [];

    if (displayedNumbers.length === numbers.length && displayedNumbers.every((number, index) => number === numbers[index])) {
      return candidate;
    }
  }

  return undefined;
}

function DateTimeInput({
  date,
  includeTime = false,
  dateFormat,
  timeFormat,
  onDateChange,
  autoFocus,
}: {
  date?: Date;
  onDateChange?: (date?: Date) => void;
  includeTime?: boolean;
  dateFormat: string;
  timeFormat: string;
  autoFocus?: boolean;
}) {
  const appLocale = useAppLocale();
  const isPersianCalendar = usesPersianCalendar(appLocale);
  const [focused, setFocused] = useState(autoFocus);
  const [invalid, setInvalid] = useState<boolean>(false);

  const replacedDateFormat = useMemo(() => {
    return dateFormat.replace('DD', 'dd').replace('YYYY', 'yyyy');
  }, [dateFormat]);

  const replacedTimeFormat = useMemo(() => {
    return timeFormat.replace('A', 'aa');
  }, [timeFormat]);

  const is12HourFormat = useMemo(() => {
    return replacedTimeFormat.includes('aa');
  }, [replacedTimeFormat]);

  const datePlaceholder = useMemo(() => {
    const today = new Date();

    return isPersianCalendar ? formatDateForLocale(today, dateFormat, appLocale) : format(today, replacedDateFormat);
  }, [appLocale, dateFormat, isPersianCalendar, replacedDateFormat]);

  const timePlaceholder = useMemo(() => {
    const today = new Date();

    return format(today, replacedTimeFormat);
  }, [replacedTimeFormat]);

  const [dateValue, setDateValue] = useState(() => {
    if (!isValid(date)) return '';
    if (date) {
      return isPersianCalendar ? formatDateForLocale(date, dateFormat, appLocale) : format(date, replacedDateFormat);
    }

    return '';
  });

  const [timeValue, setTimeValue] = useState(() => {
    if (!isValid(date)) return '';
    if (date) {
      return format(date, replacedTimeFormat);
    }

    return '';
  });

  useEffect(() => {
    if (date) {
      setDateValue(isPersianCalendar ? formatDateForLocale(date, dateFormat, appLocale) : format(date, replacedDateFormat));
      if (includeTime) {
        setTimeValue(format(date, replacedTimeFormat));
      }
    } else {
      setDateValue('');
      setTimeValue('');
    }
  }, [appLocale, date, dateFormat, includeTime, isPersianCalendar, replacedDateFormat, replacedTimeFormat]);

  const parseInputDate = useCallback((value: string) => {
    if (isPersianCalendar) {
      const jalali = parsePersianDateInput(value, dateFormat, appLocale);

      if (jalali) return jalali;
    }

    return parse(value, replacedDateFormat, new Date());
  }, [appLocale, dateFormat, isPersianCalendar, replacedDateFormat]);

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputValue = e.target.value;

    setDateValue(inputValue);

    if (inputValue.length < 8) {
      return;
    }

    try {
      let parsedDate = parseInputDate(inputValue);

      if (!isValid(parsedDate)) {
        parsedDate = new Date();
      }

      const newDate = new Date(date || Date.now());

      // Set all three at once: setting the month first on a 31st rolls over to the next month.
      newDate.setFullYear(parsedDate.getFullYear(), parsedDate.getMonth(), parsedDate.getDate());

      onDateChange?.(newDate);
    } catch (error) {
      Log.debug(error);
    }
  };

  const handleTimeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputValue = e.target.value;

    setTimeValue(inputValue);
  };

  const checkDate = useCallback(
    (value: string) => {
      if (!value) return;
      const parseDate = parseInputDate(value);

      setInvalid(!isValid(parseDate));
    },
    [parseInputDate]
  );

  const handleTimeBlur = (inputValue: string) => {
    const isAM = inputValue.toLowerCase().includes('am');

    try {
      let parsedTime = parse(inputValue, replacedTimeFormat, new Date());

      if (!isValid(parsedTime)) {
        setInvalid(true);
        parsedTime = new Date();
      } else {
        setInvalid(false);
      }

      const newDate = new Date(date || Date.now());

      let hours = parsedTime.getHours();
      const minutes = parsedTime.getMinutes();
      const seconds = parsedTime.getSeconds();

      const updatedDate = setSeconds(setMinutes(setHours(newDate, hours), minutes), seconds);

      if (is12HourFormat) {
        hours = parsedTime.getHours() % 12;
        if (isAM) {
          updatedDate.setHours(hours);
        } else {
          updatedDate.setHours(hours + 12);
        }
      }

      onDateChange?.(updatedDate);
    } catch (error) {
      Log.debug(error);
    }
  };

  return (
    <div
      data-slot='input'
      className={cn(
        inputVariants({ variant: invalid ? 'destructive' : 'default', size: 'sm' }),
        'flex w-full items-center gap-2'
      )}
      data-focused={focused}
    >
      <input
        dir='ltr'
        data-testid="datetime-date-input"
        autoFocus={autoFocus}
        type={'text'}
        className={cn('flex-1', baseInputStyles)}
        onFocus={(e) => {
          setFocused(true);
          checkDate(e.target.value);
        }}
        placeholder={datePlaceholder}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            setFocused(false);
            e.stopPropagation();
            (e.target as HTMLInputElement).blur();
            checkDate((e.target as HTMLInputElement).value);
          }
        }}
        onBlur={(e) => {
          setFocused(false);
          checkDate(e.target.value);
        }}
        value={dateValue}
        onChange={handleDateChange}
      />
      {includeTime && (
        <>
          <Separator className={'!h-4'} orientation={'vertical'} />
          <input
            dir='ltr'
            data-testid="datetime-time-input"
            className={cn(is12HourFormat ? 'w-[70px]' : 'w-[50px]', baseInputStyles)}
            type={'text'}
            placeholder={timePlaceholder}
            onFocus={() => {
              setFocused(true);
            }}
            onBlur={(e) => {
              setFocused(false);
              handleTimeBlur(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.stopPropagation();
                (e.target as HTMLInputElement).blur();
                setFocused(false);
                handleTimeBlur((e.target as HTMLInputElement).value);
              }
            }}
            value={timeValue}
            onChange={handleTimeChange}
          />
        </>
      )}
    </div>
  );
}

export default DateTimeInput;
