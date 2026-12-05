import { useTranslation } from 'react-i18next';

import { parseTimelineDisplayLimit, TIMELINE_DISPLAY_CHOICES, type TimelineDisplayLimit } from './timelineDisplayLimit';

export function TimelineDisplayLimitControl({
  value, onChange, disabled,
}: {
  value: TimelineDisplayLimit;
  onChange: (choice: TimelineDisplayLimit) => void;
  disabled: boolean;
}) {
  const { t, i18n } = useTranslation();
  const format = new Intl.NumberFormat(i18n?.resolvedLanguage || 'en');

  return (
    <label className='flex max-w-full flex-wrap items-center gap-2 text-sm text-text-secondary'>
      {t('timeline.displayLimit.label', { defaultValue: 'Show tasks' })}
      <select
        className='max-w-full rounded-300 border border-border-primary bg-fill-content px-2 py-1 text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick disabled:opacity-50'
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(parseTimelineDisplayLimit(event.currentTarget.value))}
      >
        <option value='all'>{t('timeline.displayLimit.all', { defaultValue: 'All' })}</option>
        {TIMELINE_DISPLAY_CHOICES.map((limit) => <option value={limit} key={limit}>{format.format(limit)}</option>)}
      </select>
    </label>
  );
}
