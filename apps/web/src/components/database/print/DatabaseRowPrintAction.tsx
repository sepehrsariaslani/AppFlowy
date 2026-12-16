import { Printer } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  DATABASE_PRINTABLE_FIELD_TYPES,
  databasePrintTemplatesStorageKey,
  getDatabasePrintTemplateStorage,
  readDatabasePrintTemplates,
} from '@/application/database-print-templates';
import type { DatabasePrintTemplate } from '@/application/database-print-templates';
import {
  useDatabase,
  useDatabaseContextOptional,
  useRowDataSelector,
} from '@/application/database-yjs';
import { getCellDataText } from '@/application/database-yjs/cell.parse';
import { FieldType } from '@/application/database-yjs/database.type';
import { parseNumberTypeOptions, stringifyDesktopNumberValue } from '@/application/database-yjs/fields/number/parse';
import { UIVariant, YjsDatabaseKey } from '@/application/types';
import { useCurrentUserOptional } from '@/components/main/app.hooks';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export default function DatabaseRowPrintAction({
  rowId,
  prepare,
}: {
  rowId: string;
  prepare: () => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const context = useDatabaseContextOptional();
  const database = useDatabase();
  const { row } = useRowDataSelector(rowId);
  const currentUser = useCurrentUserOptional();
  const databaseId = database?.get(YjsDatabaseKey.id) || context?.databasePageId;
  const storageKey = databasePrintTemplatesStorageKey(context?.workspaceId, currentUser?.uid, databaseId);
  const storage = getDatabasePrintTemplateStorage();
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState<DatabasePrintTemplate[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const selectedTemplate = useMemo(() => templates.find((item) => item.id === selectedId), [selectedId, templates]);

  useEffect(() => {
    if (!open) return;
    const saved = readDatabasePrintTemplates(storage, storageKey);

    setTemplates(saved);
    setSelectedId((previous) => saved.some((item) => item.id === previous) ? previous : saved[0]?.id || '');
    setError('');
  }, [open, storage, storageKey]);

  if (!context?.databasePageId || !context.workspaceId || context.variant === UIVariant.Publish) return null;

  const printRow = async () => {
    if (!selectedTemplate || !row || !database) {
      setError(t('databasePrint.printUnavailable'));
      return;
    }

    // Reserve a tab while this is still a user gesture, before awaiting editors or PDF generation.
    const tab = window.open('about:blank', '_blank');

    if (!tab) {
      setError(t('databasePrint.popupBlocked'));
      return;
    }

    tab.opener = null;
    setGenerating(true);
    setError('');

    try {
      if (!(await prepare())) {
        tab.close();
        setError(t('databasePrint.rowNotReady'));
        return;
      }

      const currentCells = row.get(YjsDatabaseKey.cells);
      const fields = database.get(YjsDatabaseKey.fields);
      const fieldValues: Record<string, string> = {};

      fields?.forEach((field, fieldId) => {
        const fieldType = Number(field.get(YjsDatabaseKey.type)) as FieldType;

        if (!DATABASE_PRINTABLE_FIELD_TYPES.has(fieldType)) return;
        const cell = currentCells?.get(fieldId);
        let value = cell ? getCellDataText(cell, field, currentUser) : '';

        if (fieldType === FieldType.Number && cell) {
          const number = cell.get(YjsDatabaseKey.data);

          if (typeof number === 'number' || typeof number === 'string') {
            value = stringifyDesktopNumberValue(number, parseNumberTypeOptions(field).format);
          }
        } else if (fieldType === FieldType.Checkbox) {
          if (value === 'Yes') value = t('databasePrint.checkboxChecked');
          if (value === 'No') value = t('databasePrint.checkboxUnchecked');
        }

        fieldValues[fieldId] = value;
      });

      const pdfModule = await import('@/application/database-print-pdf');
      const bytes = await pdfModule.generateDatabaseRowPdf(selectedTemplate.template, fieldValues);
      const url = pdfModule.createPdfObjectUrl(bytes);

      tab.location.replace(url);
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setOpen(false);
    } catch {
      tab.close();
      setError(t('databasePrint.generateFailed'));
    } finally {
      setGenerating(false);
    }
  };

  return (
    <>
      <Button
        aria-label={t('databasePrint.printRow')}
        data-testid='database-row-print'
        onClick={() => setOpen(true)}
        size='icon'
        title={t('databasePrint.printRow')}
        variant='ghost'
      >
        <Printer aria-hidden='true' className='h-4 w-4' />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir='rtl' data-testid='database-row-print-dialog'>
          <DialogHeader>
            <DialogTitle>{t('databasePrint.printRowTitle')}</DialogTitle>
            <DialogDescription>{t('databasePrint.printRowDescription')}</DialogDescription>
          </DialogHeader>
          {templates.length === 0 ? (
            <p className='rounded-md bg-surface-layer-01 px-3 py-2 text-sm text-text-secondary'>
              {t('databasePrint.noPrintTemplates')}
            </p>
          ) : (
            <label className='mt-3 block space-y-2 text-sm text-text-primary'>
              <span>{t('databasePrint.chooseTemplate')}</span>
              <select
                aria-label={t('databasePrint.chooseTemplate')}
                className='h-9 w-full rounded-md border border-line-divider bg-surface-primary px-3 text-text-primary'
                data-testid='database-row-print-template-select'
                onChange={(event) => setSelectedId(event.target.value)}
                value={selectedId}
              >
                {templates.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
          )}
          {error ? <p className='text-sm text-text-error' role='alert'>{error}</p> : null}
          <div className='mt-4 flex justify-end gap-2'>
            <Button onClick={() => setOpen(false)} variant='outline'>{t('databasePrint.cancel')}</Button>
            <Button disabled={!selectedTemplate || generating} loading={generating} onClick={() => void printRow()}>
              {generating ? t('databasePrint.generatingPdf') : t('databasePrint.generatePdf')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
