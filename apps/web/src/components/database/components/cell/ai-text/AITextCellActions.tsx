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
import { GenerateAITranslateRowPayload, YDatabaseCell, YDatabaseField, YjsDatabaseKey } from '@/application/types';
import { ReactComponent as AIIcon } from '@/assets/icons/ai_improve_writing.svg';
import { ReactComponent as CopyIcon } from '@/assets/icons/copy.svg';
import { useAIEnabled } from '@/components/app/app.hooks';
import { useCurrentUser } from '@/components/main/app.hooks';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { copyTextToClipboard } from '@/utils/copy';

const NO_SOURCE_TEXT = Symbol('No AI source text');

function AITextCellActions({
  cell,
  fieldId,
  rowId,
  loading,
  setLoading,
}: {
  cell?: AICell;
  fieldId: string;
  rowId: string;
  loading: boolean;
  setLoading: (value: boolean) => void;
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

  const handleGenerateSummary = useCallback(async () => {
    const cells = row.get(YjsDatabaseKey.cells);
    const fields = database.get(YjsDatabaseKey.fields);
    const fieldIds = Array.from(fields.keys());

    const namedValues = new Map<string, string>();

    fieldIds.forEach((fieldId) => {
      const cell = cells.get(fieldId);
      const field = fields.get(fieldId);

      if (!field) return;

      const fieldName = field.get(YjsDatabaseKey.name) || '';

      if (fieldName) {
        namedValues.set(fieldName, getCellData(cell, field));
      }
    });
    // Resolve duplicate names before dropping blanks; an earlier value
    // must not become a new input just because a later duplicate is empty.
    const entries = Array.from(namedValues).filter(([, text]) => text.trim() !== '');

    if (entries.length === 0) {
      toast.error(t('grid.aiCellNoSourceText'));
      return NO_SOURCE_TEXT;
    }

    return generateAISummaryForRow?.({ Content: Object.fromEntries(entries) });
  }, [row, generateAISummaryForRow, getCellData, database, t]);

  const handleGenerateAITranslate = useCallback(async () => {
    const cells = row.get(YjsDatabaseKey.cells);
    const cellValues: GenerateAITranslateRowPayload['cells'] = [];
    const fields = database.get(YjsDatabaseKey.fields);

    const fieldIds = Array.from(fields.keys());

    fieldIds.forEach((fieldId) => {
      const cell = cells.get(fieldId);
      const field = fields.get(fieldId);

      const fieldName = field?.get(YjsDatabaseKey.name) || '';

      if (fieldName) {
        const content = getCellData(cell, field);

        if (content.trim() !== '') cellValues.push({ content, title: fieldName });
      }
    });

    if (cellValues.length === 0) {
      toast.error(t('grid.aiCellNoSourceText'));
      return NO_SOURCE_TEXT;
    }

    return generateAITranslateForRow?.({ cells: cellValues, language, include_header: false });
  }, [getCellData, database, row, language, generateAITranslateForRow, t]);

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
      const result = type === FieldType.Summary ? await handleGenerateSummary() : await handleGenerateAITranslate();

      if (result === NO_SOURCE_TEXT) return;
      if (typeof result !== 'string' || !result.trim()) {
        toast.error(t('grid.aiCellNoGeneratedText'));
        return;
      }
      const status = await updateCell(result, undefined, {
        policy: 'skip',
        shouldWrite: (current) => row.get(YjsDatabaseKey.cells) === cells &&
          database.get(YjsDatabaseKey.fields)?.get(fieldId) === targetField &&
          Number(targetField.get(YjsDatabaseKey.type)) === type &&
          current === before &&
          current?.get(YjsDatabaseKey.data) === initialText &&
          current?.get(YjsDatabaseKey.last_modified) === initialModified,
      });

      if (status === 'cancelled') toast.error(t('grid.aiCellChangedBeforeResult'));
      if (status === undefined) toast.error(t('grid.aiCellResultNotSaved'));
    } catch {
      toast.error(t('grid.aiCellGenerationFailed'));
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [canGenerate, database, fieldId, handleGenerateAITranslate, handleGenerateSummary, loading, row, setLoading, t, type, updateCell]);

  if (!canGenerate && !cell?.data) return null;

  return (
    <div
      data-testid={`ai-cell-actions-${rowId}-${fieldId}`}
      onClick={(e) => {
        e.stopPropagation();
      }}
      className={'absolute right-1 top-1 flex items-center gap-1'}
    >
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
