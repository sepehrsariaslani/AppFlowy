import { useAppLocale } from '@/i18n/useAppLocale';
import { resolveWeekStart } from '@/utils/week-start';

export function useWeekStart(value: unknown) {
  return resolveWeekStart(value, useAppLocale());
}
