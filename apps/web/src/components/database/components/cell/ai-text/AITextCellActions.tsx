import { useCallback, useMemo, useRef } from 'react';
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
import { YDatabaseCell, YDatabaseField, YjsDatabaseKey } from '@/application/types';
import { ReactComponent as AIIcon } from '@/assets/icons/ai_improve_writing.svg';
import { ReactComponent as CopyIcon } from '@/assets/icons/copy.svg';
import { ReactComponent as InfoIcon } from '@/assets/icons/info.svg';
import { useAIEnabled } from '@/components/app/app.hooks';
import { useCurrentUser } from '@/components/main/app.hooks';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { copyTextToClipboard } from '@/utils/copy';

function AITextCellActions({
  cell,
  fieldId,
  rowId,
  loading,
  setLoading,
  onReviewSources,
}: {
  cell?: AICell;
  fieldId: string;
  rowId: string;
  loading: boolean;
  setLoading: (value: boolean) => void;
  onReviewSources: (names: string[], trigger: HTMLButtonElement) => void;
}) {
  const { t } = useTranslation();
  const aiEnabled = useAIEnabled();
  const { field, clock } = useFieldSelector(fieldId);

  const language = useMemo(() => {
    const lang = parseAITranslateTypeOption(field).language;

    return languageTexts.find((option) => option.value === lang)?.label || languageTexts[0].label;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field, clock]);

  const handleCopy = async () => {
    if (!cell?.data) return;
    try {
      await copyTextToClipboard(cell.data);
      toast.success(t('grid.url.copiedNotification'));
    } catch {
      toast.error(t('grid.aiCellCopyFailed'));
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
    const entries: [string, string][] = [];

    for (const [sourceId, field] of fields.entries()) {
      if (!field) continue;
      const name = field.get(YjsDatabaseKey.name) || '';

      if (name) entries.push([name, getCellData(cells.get(sourceId), field)]);
    }

    // Summary resolves duplicate names before dropping blanks. Translation
    // preserves all nonempty entries in their original order.
    return (targetType === FieldType.Summary ? Array.from(new Map(entries)) : entries)
      .filter(([, text]) => text.trim() !== '');
  }, [row, database, getCellData]);

  const loadingRef = useRef(false);

  const handleGenerate = useCallback(async () => {
    if (!canGenerate || loading || loadingRef.current) return;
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
      const sourceEntries = readSourceEntries(type);

      if (!sourceEntries.length) {
        toast.error(t('grid.aiCellNoSourceText'));
        return;
      }

      const result = type === FieldType.Summary
        ? await generateAISummaryForRow?.({ Content: Object.fromEntries(sourceEntries) })
        : await generateAITranslateForRow?.({
          cells: sourceEntries.map(([title, content]) => ({ title, content })),
          language,
          include_header: false,
        });
      if (typeof result !== 'string' || !result.trim()) {
        toast.error(t('grid.aiCellNoGeneratedText'));
        return;
      }
      const status = await updateCell(result, undefined, {
        policy: 'skip',
        shouldWrite: (current) => {
          if (row.get(YjsDatabaseKey.cells) !== cells ||
            database.get(YjsDatabaseKey.fields)?.get(fieldId) !== targetField ||
            Number(targetField.get(YjsDatabaseKey.type)) !== type ||
            current !== before ||
            current?.get(YjsDatabaseKey.data) !== initialText ||
            current?.get(YjsDatabaseKey.last_modified) !== initialModified) return false;

          const latest = readSourceEntries(type);

          return latest.length === sourceEntries.length &&
            latest.every(([name, text], index) => name === sourceEntries[index][0] && text === sourceEntries[index][1]);
        },
      });

      if (status === 'cancelled') toast.error(t('grid.aiCellChangedBeforeResult'));
      if (status === undefined) toast.error(t('grid.aiCellResultNotSaved'));
    } catch {
      toast.error(t('grid.aiCellGenerationFailed'));
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [canGenerate, database, fieldId, generateAISummaryForRow, generateAITranslateForRow, language, loading, readSourceEntries, row, setLoading, t, type, updateCell]);

  if (!canGenerate && !cell?.data) return null;

  return (
    <div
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
            const names = readSourceEntries(type).map(([name]) => name);

            onReviewSources(names, event.currentTarget);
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
              onClick={handleGenerate}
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
              onClick={handleCopy}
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
    </div>
  );
}

export default AITextCellActions;
