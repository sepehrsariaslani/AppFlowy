import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  FieldType,
  getRowTimeString,
  isAIFieldType,
  useDatabase,
  useDatabaseContext,
  useFieldSelector,
  useRowData,
} from '@/application/database-yjs';
import { getCellDataText } from '@/application/database-yjs/cell.parse';
import { AICell } from '@/application/database-yjs/cell.type';
import { useUpdateCellDispatch } from '@/application/database-yjs/dispatch';
import { languageTexts, parseAITranslateTypeOption } from '@/application/database-yjs/fields/ai-translate';
import { normalizeDatabaseSearchText } from '@/application/database-yjs/search-normalization';
import { YDatabaseCell, YDatabaseField, YjsDatabaseKey } from '@/application/types';
import { ReactComponent as AIIcon } from '@/assets/icons/ai_improve_writing.svg';
import { ReactComponent as CopyIcon } from '@/assets/icons/copy.svg';
import { ReactComponent as InfoIcon } from '@/assets/icons/info.svg';
import { useAIEnabled } from '@/components/app/app.hooks';
import { useCurrentUser } from '@/components/main/app.hooks';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAppLocale } from '@/i18n/useAppLocale';
import { copyTextToClipboard } from '@/utils/copy';

type Source = { id: string; name: string; text: string };
type ReviewedSource = Pick<Source, 'id' | 'name'>;
type Review = { type: FieldType; fields: ReviewedSource[]; language?: string };
type Draft = { original: string; text: string; sources: ReviewedSource[]; save: () => Promise<boolean> };

const targetLanguageKeys: Record<string, string> = {
  English: 'english',
  'Traditional Chinese': 'traditionalChinese',
  Spanish: 'spanish',
  French: 'french',
  German: 'german',
  Hindi: 'hindi',
  Portuguese: 'portuguese',
  'Standard Arabic': 'arabic',
  'Simplified Chinese': 'simplifiedChinese',
};

function readTranslateLanguage(field: YDatabaseField) {
  const language = parseAITranslateTypeOption(field).language;

  return languageTexts.find((option) => option.value === language)?.label ?? languageTexts[0].label;
}

function AITextCellActions({
  cell,
  fieldId,
  rowId,
  loading,
  setLoading,
  isHovering,
  onReviewOpenChange,
  focusCell,
}: {
  cell?: AICell;
  fieldId: string;
  rowId: string;
  loading: boolean;
  setLoading: (value: boolean) => void;
  isHovering?: boolean;
  onReviewOpenChange: (open: boolean) => void;
  focusCell: () => void;
}) {
  const { t } = useTranslation();
  const locale = useAppLocale();
  const aiEnabled = useAIEnabled();
  const { field } = useFieldSelector(fieldId);

  const copyInFlight = useRef(false);
  const [copying, setCopying] = useState(false);
  const handleCopy = async (text: string | undefined, successKey: string) => {
    if (!text || copyInFlight.current) return;
    copyInFlight.current = true;
    setCopying(true);
    try {
      await copyTextToClipboard(text);
      toast.success(t(successKey));
    } catch {
      toast.error(t('grid.aiCellCopyFailed'));
    } finally {
      copyInFlight.current = false;
      setCopying(false);
    }
  };

  const database = useDatabase();
  const type = Number(field?.get(YjsDatabaseKey.type)) as FieldType;
  const row = useRowData(rowId);
  const updateCell = useUpdateCellDispatch(rowId, fieldId);
  const { generateAITranslateForRow, generateAISummaryForRow } = useDatabaseContext();
  const currentUser = useCurrentUser();
  const canGenerate = aiEnabled && (type === FieldType.Summary
    ? Boolean(generateAISummaryForRow)
    : type === FieldType.Translate && Boolean(generateAITranslateForRow));

  const [review, setReview] = useState<Review | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const reviewToken = useRef(0);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [sourceSearch, setSourceSearch] = useState('');
  const sourceSearchInput = useRef<HTMLInputElement>(null);
  const sourceTerms = normalizeDatabaseSearchText(sourceSearch).split(/\s+/).filter(Boolean);
  const matchingSources = review?.fields.filter(({ name }) => {
    const normalized = normalizeDatabaseSearchText(name);

    return sourceTerms.every((term) => normalized.includes(term));
  }) ?? [];
  const selectedOutsideSearch = selected.size - matchingSources.filter(({ id }) => selected.has(id)).length;
  const matchesAlreadySelected = selected.size === matchingSources.length && selectedOutsideSearch === 0;
  const canSelectMatches = matchingSources.length > 0 && !matchesAlreadySelected;
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const stageFocus = useRef<{ trigger: HTMLButtonElement; preview: boolean } | null>(null);
  const reviewTitle = useRef<HTMLHeadingElement>(null);
  const reviewOpen = Boolean(review && canGenerate && review.type === type);

  useEffect(() => () => { reviewToken.current += 1; }, []);

  useLayoutEffect(() => {
    const pending = stageFocus.current;

    if (!reviewOpen || !pending || pending.preview !== Boolean(draft)) return;
    stageFocus.current = null;
    const { trigger } = pending;
    const { activeElement, body } = trigger.ownerDocument;

    // The trigger can be disabled or replaced while its result is arriving.
    // Never leave keyboard focus on the new Apply action implicitly.
    if (activeElement === trigger || activeElement === body) reviewTitle.current?.focus();
  }, [draft, reviewOpen]);

  const closeReview = useCallback(() => {
    reviewToken.current += 1;
    stageFocus.current = null;
    setReview(null);
    setDraft(null);
    onReviewOpenChange(false);
  }, [onReviewOpenChange]);

  useEffect(() => {
    if (review && !reviewOpen) closeReview();
  }, [closeReview, review, reviewOpen]);

  const getCellData = useCallback(
    (cell: YDatabaseCell, field: YDatabaseField) => {
      if (!currentUser) return '';
      const type = Number(field?.get(YjsDatabaseKey.type));

      if (type === FieldType.CreatedTime) {
        return getRowTimeString(field, row.get(YjsDatabaseKey.created_at), currentUser) || '';
      } else if (type === FieldType.LastEditedTime) {
        return getRowTimeString(field, row.get(YjsDatabaseKey.last_modified), currentUser) || '';
      } else if (cell && !isAIFieldType(type)) {
        try {
          return getCellDataText(cell, field, currentUser);
        } catch (e) {
          console.error(e);
          return '';
        }
      }

      return '';
    },
    [currentUser, row]
  );

  const readSourceEntries = useCallback((targetType: FieldType) => {
    const cells = row.get(YjsDatabaseKey.cells);
    const fields = database.get(YjsDatabaseKey.fields);
    const entries: Source[] = [];

    for (const [sourceId, field] of fields.entries()) {
      if (!field) continue;
      const name = field.get(YjsDatabaseKey.name) || '';

      if (name) entries.push({ id: sourceId, name, text: getCellData(cells.get(sourceId), field) });
    }

    // Summary resolves duplicate names before dropping blanks. Translation
    // preserves all nonempty entries in their original order.
    const effective = targetType === FieldType.Summary
      ? Array.from(new Map(entries.map((entry) => [entry.name, entry] as const)).values())
      : entries;
    return effective.filter(({ text }) => text.trim() !== '');
  }, [row, database, getCellData]);

  const loadingRef = useRef(false);

  const handleGenerate = useCallback(async (reviewed?: ReviewedSource[], reviewedLanguage?: string) => {
    if (!canGenerate || loading || loadingRef.current) return;
    const token = reviewToken.current;

    loadingRef.current = true;
    setLoading(true);
    try {
      const cells = row.get(YjsDatabaseKey.cells);
      const fields = database.get(YjsDatabaseKey.fields);
      const targetField = fields.get(fieldId);

      if (!targetField || Number(targetField.get(YjsDatabaseKey.type)) !== type) return;
      const before = cells.get(fieldId);
      const initialText = before?.get(YjsDatabaseKey.data);
      const initialModified = before?.get(YjsDatabaseKey.last_modified);
      const chosen = reviewed && new Map(reviewed.map(({ id, name }) => [id, name] as const));
      const readChosen = () => readSourceEntries(type).filter(({ id }) => !chosen || chosen.has(id));
      const sourceEntries = readChosen();

      if (chosen && (!chosen.size || sourceEntries.length !== chosen.size ||
        sourceEntries.some(({ id, name }) => chosen.get(id) !== name))) {
        toast.error(t('grid.aiCellReviewSourcesChanged'));
        return;
      }

      if (!sourceEntries.length) {
        toast.error(t('grid.aiCellNoSourceText'));
        return;
      }

      const language = type === FieldType.Translate ? readTranslateLanguage(targetField) : '';

      if (reviewed && type === FieldType.Translate && language !== reviewedLanguage) {
        toast.error(t('grid.aiCellReviewLanguageChanged'));
        return;
      }

      const languageChanged = () => type === FieldType.Translate && readTranslateLanguage(targetField) !== language;
      const result = type === FieldType.Summary
        ? await generateAISummaryForRow?.({ Content: Object.fromEntries(sourceEntries.map(({ name, text }) => [name, text] as const)) })
        : await generateAITranslateForRow?.({
          cells: sourceEntries.map(({ name: title, text: content }) => ({ title, content })),
          language,
          include_header: false,
        });
      if (reviewed && token !== reviewToken.current) return;
      if (languageChanged()) {
        toast.error(t('grid.aiCellTranslateLanguageChanged'));
        return;
      }

      if (typeof result !== 'string' || !result.trim()) {
        toast.error(t('grid.aiCellNoGeneratedText'));
        return;
      }
      const matchesOriginal = (current: YDatabaseCell | undefined) => {
        if ((reviewed && token !== reviewToken.current) ||
          row.get(YjsDatabaseKey.cells) !== cells ||
          database.get(YjsDatabaseKey.fields)?.get(fieldId) !== targetField ||
          Number(targetField.get(YjsDatabaseKey.type)) !== type ||
          languageChanged() ||
          current !== before ||
          current?.get(YjsDatabaseKey.data) !== initialText ||
          current?.get(YjsDatabaseKey.last_modified) !== initialModified) return false;

        const latest = readChosen();

        return latest.length === sourceEntries.length && latest.every(({ id, name, text }, index) => {
          const prior = sourceEntries[index];

          return id === prior.id && name === prior.name && text === prior.text;
        });
      };
      const save = async () => {
        // A visible draft may have been open for a while. Avoid even starting
        // the dispatch for a stale snapshot; its transaction guard still runs.
        if (reviewed && !matchesOriginal(cells.get(fieldId))) {
          toast.error(t(languageChanged() ? 'grid.aiCellTranslateLanguageChanged' : 'grid.aiCellChangedBeforeResult'));
          return false;
        }
        const status = await updateCell(result, undefined, { policy: 'skip', shouldWrite: matchesOriginal });

        if (status === 'cancelled') {
          toast.error(t(languageChanged() ? 'grid.aiCellTranslateLanguageChanged' : 'grid.aiCellChangedBeforeResult'));
        }
        if (status === undefined) toast.error(t('grid.aiCellResultNotSaved'));
        return status === 'written' || status === 'noop';
      };

      if (reviewed) {
        setDraft({
          original: typeof initialText === 'string' ? initialText : '',
          text: result,
          sources: sourceEntries.map(({ id, name }) => ({ id, name })),
          save,
        });
      } else {
        await save();
      }
    } catch {
      if (!reviewed || token === reviewToken.current) {
        toast.error(t('grid.aiCellGenerationFailed'));
      }
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [canGenerate, database, fieldId, generateAISummaryForRow, generateAITranslateForRow, loading, readSourceEntries, row, setLoading, t, type, updateCell]);

  if (!canGenerate && !cell?.data) return null;

  return (
    <>
    {isHovering && <div
      data-testid={`ai-cell-actions-${rowId}-${fieldId}`}
      onClick={(e) => {
        e.stopPropagation();
      }}
      className={'absolute end-1 top-1 flex items-center gap-1'}
    >
      {canGenerate && !loading && (
        <Button type='button' variant='outline' size='icon'
          aria-label={t('grid.aiCellReviewSources')} title={t('grid.aiCellReviewSources')}
          onClick={(event) => {
            const fields = readSourceEntries(type).map(({ id, name }) => ({ id, name }));

            returnFocus.current = event.currentTarget;
            setDraft(null);
            setReview({ type, fields, language: type === FieldType.Translate && field ? readTranslateLanguage(field) : undefined });
            setSelected(new Set(fields.map(({ id }) => id)));
            setSourceSearch('');
            onReviewOpenChange(true);
          }}>
          <InfoIcon aria-hidden='true' className='h-5 w-5' />
        </Button>
      )}
      {canGenerate && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              data-testid={`ai-generate-button-${rowId}-${fieldId}`}
              variant={'outline'}
              size={'icon'}
              type='button'
              aria-label={t('tooltip.aiGenerate')}
              loading={loading}
              onClick={() => void handleGenerate()}
              className={
                'bg-surface-primary hover:border-border-featured-thick hover:bg-surface-primary-hover hover:text-text-featured'
              }
            >
              {loading ? <Progress variant={'primary'} /> : <AIIcon className={'h-5 w-5'} />}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('tooltip.aiGenerate')}</TooltipContent>
        </Tooltip>
      )}

      {!loading && cell?.data && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              data-testid={`ai-copy-button-${rowId}-${fieldId}`}
              type='button'
              aria-label={t('settings.menu.clickToCopy')}
              loading={copying}
              onClick={() => void handleCopy(cell.data, 'grid.url.copiedNotification')}
              variant={'outline'}
              size={'icon'}
              className={'bg-surface-primary hover:bg-surface-primary-hover'}
            >
              <CopyIcon className={'h-5 w-5'} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('settings.menu.clickToCopy')}</TooltipContent>
        </Tooltip>
      )}
    </div>}
    <Dialog open={reviewOpen} onOpenChange={(open) => { if (!open) closeReview(); }}>
      {reviewOpen && review && (
        <DialogContent className='whitespace-normal' onClick={(event) => event.stopPropagation()}
          onEscapeKeyDown={(event) => {
            const input = sourceSearchInput.current;

            // Radix handles Escape in a document capture listener before the
            // input's keydown handler can consume it.
            if (!input || input !== input.ownerDocument.activeElement) return;
            if (event.isComposing) {
              event.preventDefault();
              return;
            }

            if (sourceSearch) {
              event.preventDefault();
              setSourceSearch('');
            }
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const trigger = returnFocus.current;

            returnFocus.current = null;
            if (trigger?.isConnected) trigger.focus();
            else focusCell();
          }}>
          <DialogHeader className='pe-10'>
            <DialogTitle asChild>
              <h2 ref={reviewTitle} tabIndex={-1}>
                {t(draft ? 'grid.aiCellPreviewResult' : 'grid.aiCellReviewSources')}
              </h2>
            </DialogTitle>
            <DialogDescription>{t(draft ? 'grid.aiCellPreviewResultDescription' : 'grid.aiCellReviewSourcesDescription')}</DialogDescription>
          </DialogHeader>
          {review.language && (
            <p className='text-sm text-text-secondary'>
              {t('grid.aiCellTargetLanguage')}{' '}
              <bdi dir='auto'>{targetLanguageKeys[review.language]
                ? t(`grid.aiCellTargetLanguages.${targetLanguageKeys[review.language]}`)
                : review.language}</bdi>
            </p>
          )}
          {draft ? (
            <div className='grid max-h-[45dvh] min-w-0 gap-3 overflow-y-auto sm:grid-cols-2'>
              <details className='min-w-0 rounded border border-border-primary p-3 text-sm sm:col-span-2'>
                <summary className='cursor-pointer font-medium'>{t('grid.aiCellPreviewSourceFields')}</summary>
                <ul className='mt-2 list-disc ps-5 text-text-secondary'>
                  {draft.sources.map(({ id, name }) => (
                    <li key={id}><bdi dir='auto' className='break-words'>{name}</bdi></li>
                  ))}
                </ul>
              </details>
              <div className='min-w-0 rounded border border-border-primary p-3'>
                <h3 className='mb-2 text-sm font-medium'>{t('grid.aiCellPreviewCurrentValue')}</h3>
                {draft.original.trim() ? (
                  <p dir='auto' className='whitespace-pre-wrap break-words text-sm'>{draft.original}</p>
                ) : <p className='text-sm text-text-secondary'>{t('grid.aiCellPreviewEmptyValue')}</p>}
              </div>
              <div className='min-w-0 rounded border border-border-primary p-3'>
                <h3 className='mb-2 text-sm font-medium'>{t('grid.aiCellPreviewSuggestedValue')}</h3>
                <p dir='auto' className='whitespace-pre-wrap break-words text-sm'>{draft.text}</p>
              </div>
            </div>
          ) : review.fields.length ? (
            <div className='min-w-0'>
              <div className='mb-2 flex min-w-0 items-center gap-2'>
                <Input ref={sourceSearchInput} type='search' dir='auto' value={sourceSearch} maxLength={100} disabled={loading}
                  aria-label={t('grid.aiCellSearchSources')} placeholder={t('grid.aiCellSearchSources')}
                  className='min-w-0 flex-1'
                  onChange={(event) => setSourceSearch(event.currentTarget.value)} />
                {sourceSearch && (
                  <Button type='button' variant='ghost' size='sm' disabled={loading}
                    onClick={() => {
                      if (loadingRef.current) return;
                      setSourceSearch('');
                      sourceSearchInput.current?.focus();
                    }}>
                    {t('grid.aiCellClearSourceSearch')}
                  </Button>
                )}
              </div>
              <div className='mb-2 flex flex-wrap gap-2'>
                <Button asChild variant='ghost' size='sm'>
                  <button type='button' disabled={loading} aria-disabled={!canSelectMatches || loading || undefined}
                    onClick={() => {
                      if (loadingRef.current || !canSelectMatches) return;
                      setSelected(new Set(matchingSources.map(({ id }) => id)));
                    }}>
                    {t(sourceTerms.length ? 'grid.aiCellSelectOnlyMatchingSources' : 'grid.aiCellSelectAllSources')}
                  </button>
                </Button>
                <Button asChild variant='ghost' size='sm'>
                  <button type='button' disabled={loading} aria-disabled={!selected.size || loading || undefined}
                    onClick={() => {
                      if (loadingRef.current || !selected.size) return;
                      setSelected(new Set());
                    }}>
                    {t('grid.aiCellClearSources')}
                  </button>
                </Button>
                <p role='status' aria-atomic='true' className='px-1 text-sm text-text-secondary'>
                  {t('grid.aiCellSelectedSourceCount', {
                    selected: selected.size.toLocaleString(locale),
                    total: review.fields.length.toLocaleString(locale),
                  })}
                  {sourceTerms.length > 0 && <span className='ms-2'>
                    {matchingSources.length
                      ? t('grid.aiCellMatchingSourcesCount', { value: matchingSources.length.toLocaleString(locale) })
                      : t('grid.aiCellNoSourceMatches')}
                  </span>}
                  {selectedOutsideSearch > 0 && <span className='ms-2'>
                    {t('grid.aiCellSelectedOutsideSearch', { value: selectedOutsideSearch.toLocaleString(locale) })}
                  </span>}
                </p>
              </div>
              <ul className='max-h-[45dvh] space-y-2 overflow-y-auto text-sm'>
                {matchingSources.map(({ id, name }) => (
                  <li key={id}>
                    <label className='flex items-start gap-2'>
                      <input type='checkbox' checked={selected.has(id)} disabled={loading} onChange={(event) => {
                        const checked = event.currentTarget.checked;
                        setSelected((previous) => {
                          const next = new Set(previous);
                          if (checked) next.add(id);
                          else next.delete(id);
                          return next;
                        });
                      }} />
                      <bdi dir='auto' className='break-words'>{name}</bdi>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ) : <p className='text-sm text-text-secondary'>{t('grid.aiCellNoSourceText')}</p>}
          <DialogFooter>
            <Button type='button' variant='outline' onClick={closeReview}>{t('button.cancel')}</Button>
            {draft && (
              <Button type='button' variant='outline' disabled={loading || copying}
                onClick={(event) => {
                  if (loadingRef.current || copyInFlight.current) return;
                  const trigger = event.currentTarget;

                  stageFocus.current = trigger.ownerDocument.activeElement === trigger ? { trigger, preview: false } : null;
                  setDraft(null);
                }}>
                {t('grid.aiCellReturnToSources')}
              </Button>
            )}
            {draft && (
              <Button type='button' variant='outline' loading={copying} disabled={loading}
                onClick={() => void handleCopy(draft.text, 'grid.aiCellPreviewCopied')}>
                {t('grid.aiCellCopyPreview')}
              </Button>
            )}
            {draft ? (
              <Button type='button' loading={loading} onClick={async (event) => {
                if (!canGenerate || loading || loadingRef.current) return;
                const token = reviewToken.current;
                const trigger = event.currentTarget;
                const wasFocused = trigger.ownerDocument.activeElement === trigger;
                const discardDraft = () => {
                  stageFocus.current = wasFocused ? { trigger, preview: false } : null;
                  setDraft(null);
                };

                loadingRef.current = true;
                setLoading(true);
                try {
                  const written = await draft.save();

                  if (token !== reviewToken.current) return;
                  // A failed guard invalidates the displayed draft; never retry implicitly.
                  if (written) closeReview();
                  else discardDraft();
                } catch {
                  toast.error(t('grid.aiCellResultNotSaved'));
                  if (token === reviewToken.current) discardDraft();
                } finally {
                  loadingRef.current = false;
                  setLoading(false);
                }
              }}>
                {t('grid.aiCellApplyResult')}
              </Button>
            ) : (
              <Button type='button' disabled={!selected.size} loading={loading} onClick={(event) => {
                const reviewed = review.fields.filter(({ id }) => selected.has(id));

                if (!reviewed.length || loadingRef.current) return;
                const trigger = event.currentTarget;
                stageFocus.current = trigger.ownerDocument.activeElement === trigger ? { trigger, preview: true } : null;
                void handleGenerate(reviewed, review.language);
              }}>
                {t('grid.aiCellGenerateFromSelection')}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
    </>
  );
}

export default AITextCellActions;
