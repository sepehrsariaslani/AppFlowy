import { memo, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { TimelineDependencyLink, TimelineDependencyType } from '@/application/database-yjs';
import { ReactComponent as DeleteIcon } from '@/assets/icons/delete.svg';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { localizeNumberDigits, normalizeNumericInput } from '@/utils/persian-number';

import { TimelineLinkSelection } from './TimelineArrows';

const LINK_TYPES: { value: TimelineDependencyType; short: string; labelKey: string; fallback: string }[] = [
  {
    value: TimelineDependencyType.FinishToStart,
    short: 'FS',
    labelKey: 'timeline.link.finishToStart',
    fallback: 'Finish to start',
  },
  {
    value: TimelineDependencyType.StartToStart,
    short: 'SS',
    labelKey: 'timeline.link.startToStart',
    fallback: 'Start to start',
  },
  {
    value: TimelineDependencyType.FinishToFinish,
    short: 'FF',
    labelKey: 'timeline.link.finishToFinish',
    fallback: 'Finish to finish',
  },
  {
    value: TimelineDependencyType.StartToFinish,
    short: 'SF',
    labelKey: 'timeline.link.startToFinish',
    fallback: 'Start to finish',
  },
];

const MAX_LAG_DAYS = 36_500;

export function parseTimelineLinkLag(raw: string): number | undefined {
  // Unlike ordinary number properties, this field accepts only a whole number of days.
  if (raw.includes('٬')) return undefined;
  const normalized = normalizeNumericInput(raw).trim();

  if (!/^[+-]?\d+$/.test(normalized)) return undefined;
  const days = Number(normalized);

  return Number.isSafeInteger(days) && Math.abs(days) <= MAX_LAG_DAYS ? days || 0 : undefined;
}

interface TimelineLinkEditorProps {
  selection: TimelineLinkSelection | null;
  link: TimelineDependencyLink;
  predecessorTitle: string;
  successorTitle: string;
  readOnly: boolean;
  onChange: (link: TimelineDependencyLink) => void;
  onRemove: () => void;
  onClose: () => void;
}

/**
 * Popover opened by clicking a dependency arrow: the link's type (finish /
 * start-to-start / finish), its lag in days (negative = lead) and removal.
 * Anchored at the click point inside the canvas body.
 */
export const TimelineLinkEditor = memo(function TimelineLinkEditor({
  selection,
  link,
  predecessorTitle,
  successorTitle,
  readOnly,
  onChange,
  onRemove,
  onClose,
}: TimelineLinkEditorProps) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const formatLag = (value: number) => localizeNumberDigits(String(value), i18n?.resolvedLanguage ?? '');
  const [base, setBase] = useState(link);
  const [lagText, setLagText] = useState(() => formatLag(link.lag));
  const [type, setType] = useState(link.type);
  const [attempted, setAttempted] = useState(false);

  // Another edit arrived: do not leave a draft that could silently overwrite it.
  if (base.type !== link.type || base.lag !== link.lag) {
    setBase(link);
    setType(link.type);
    setLagText(formatLag(link.lag));
    setAttempted(false);
  }

  // A legacy stored value remains intact unless the user replaces it.
  const lag = lagText === formatLag(link.lag) ? link.lag : parseTimelineLinkLag(lagText);
  const invalidLag = attempted && lag === undefined;
  const dirty = lagText !== formatLag(link.lag) || type !== link.type;

  return (
    <Popover open={selection !== null} onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor asChild>
        <span
          aria-hidden
          className='pointer-events-none absolute h-0 w-0'
          style={{ left: selection?.x ?? 0, top: selection?.y ?? 0 }}
        />
      </PopoverAnchor>
      <PopoverContent
        align='start'
        side='bottom'
        sideOffset={8}
        className='w-[280px] max-w-[calc(100vw_-_24px)] p-3'
        data-testid='timeline-link-editor'
        aria-labelledby={`${id}-title`}
        dir={i18n?.dir?.()}
      >
        <div id={`${id}-title`} className='mb-2 text-xs text-text-secondary'>
          {t('timeline.link.title', { defaultValue: 'Dependency' })}
        </div>
        <div dir='ltr' className='mb-3 flex items-center gap-1 text-start text-sm text-text-primary' data-testid='timeline-link-editor-title'>
          <bdi className='min-w-0 truncate'>{predecessorTitle}</bdi><span aria-hidden='true'>→</span>
          <span className='sr-only'>{t('timeline.blocking', { defaultValue: 'Blocking' })}</span>
          <bdi className='min-w-0 truncate'>{successorTitle}</bdi>
        </div>

        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (readOnly || !dirty) return;
            if (lag === undefined) {
              setAttempted(true);
              return;
            }
            if (lag !== link.lag || type !== link.type) onChange({ type, lag });
            setLagText(formatLag(lag));
            setAttempted(false);
          }}
        >
          <fieldset className='mb-3 min-w-0' disabled={readOnly}>
            <legend className='mb-1 text-xs text-text-secondary'>
              {t('timeline.link.type', { defaultValue: 'Type' })}
            </legend>
            <div className='grid grid-cols-4 gap-1'>
              {LINK_TYPES.map((option) => (
                <label key={option.value} title={t(option.labelKey, { defaultValue: option.fallback })} className='relative'>
                  <input
                    type='radio'
                    name={`${id}-type`}
                    value={option.value}
                    checked={type === option.value}
                    aria-label={t(option.labelKey, { defaultValue: option.fallback })}
                    data-testid={`timeline-link-type-${option.value}`}
                    onChange={() => setType(option.value)}
                    className='peer sr-only'
                  />
                  <span aria-hidden='true' className={cn(
                    'flex h-7 cursor-pointer items-center justify-center rounded-200 border text-xs font-medium',
                    'peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-border-theme-thick peer-disabled:cursor-default',
                    type === option.value
                      ? 'border-fill-theme-thick bg-fill-theme-select text-text-primary'
                      : 'border-border-primary text-text-secondary'
                  )}>{option.short}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <label className='mb-1 block text-xs text-text-secondary' htmlFor={`${id}-lag`}>
            {t('timeline.link.lag', { defaultValue: 'Lag (days)' })}
          </label>
          <Input
            id={`${id}-lag`}
            dir='ltr'
            value={lagText}
            disabled={readOnly}
            aria-invalid={invalidLag || undefined}
            aria-describedby={invalidLag ? `${id}-lag-hint ${id}-lag-error` : `${id}-lag-hint`}
            data-testid='timeline-link-lag'
            onChange={(event) => {
              setLagText(event.target.value);
              setAttempted(false);
            }}
          />
          <p id={`${id}-lag-hint`} className='mt-1 text-xs text-text-secondary'>
            {t('timeline.link.lagHint', { defaultValue: 'Use zero for no offset, or a negative number to start earlier.' })}
          </p>
          {invalidLag && <p id={`${id}-lag-error`} className='mt-1 text-xs text-text-error' role='alert'>
            {t('timeline.link.invalidLag', { defaultValue: 'Enter a whole number from −36,500 to 36,500.' })}
          </p>}
          {!readOnly && (
            <Button type='submit' size='sm' className='mt-3' disabled={!dirty} data-testid='timeline-link-apply'>
              {t('timeline.link.apply', { defaultValue: 'Apply changes' })}
            </Button>
          )}
        </form>

        {!readOnly ? (
          <Button
            variant='ghost'
            size='sm'
            className='mt-3 w-full justify-start text-text-error hover:text-text-error'
            data-testid='timeline-link-remove'
            onClick={onRemove}
          >
            <DeleteIcon aria-hidden className='h-4 w-4' />
            {t('timeline.link.remove', { defaultValue: 'Remove dependency' })}
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
});
