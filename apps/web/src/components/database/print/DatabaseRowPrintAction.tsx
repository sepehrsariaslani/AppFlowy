import { Printer } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { buildDatabasePrintRowValues } from '@/application/database-print-data';
import {
  databasePrintTemplatesStorageKey,
  getDatabasePrintTemplateStorage,
  readDatabasePrintTemplates,
} from '@/application/database-print-templates';
import {
  getRemoteDatabasePrintTemplate,
  listRemoteDatabasePrintTemplates,
  mergeDatabasePrintTemplateRecords,
  resolveDatabasePrintTemplateContent,
} from '@/application/database-print-template-api';
import type { DatabasePrintTemplateRecord } from '@/application/database-print-templates';
import { useDatabase, useDatabaseContextOptional, useRowDataSelector } from '@/application/database-yjs';
import { formatErrorForLogging } from '@/application/utils/error-utils';
import { UIVariant, YjsDatabaseKey } from '@/application/types';
import { useCurrentUserOptional } from '@/components/main/app.hooks';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Log } from '@/utils/log';

export default function DatabaseRowPrintAction({
  rowId,
  prepare,
  open: controlledOpen,
  onOpenChange,
}: {
  rowId: string;
  prepare: () => Promise<boolean>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const context = useDatabaseContextOptional();
  const database = useDatabase();
  const { row } = useRowDataSelector(rowId);
  const currentUser = useCurrentUserOptional();
  const databaseId = database?.get(YjsDatabaseKey.id) || context?.databasePageId;
  const storageKey = databasePrintTemplatesStorageKey(context?.workspaceId, currentUser?.uid, databaseId);
  const storage = getDatabasePrintTemplateStorage();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;
  const [templates, setTemplates] = useState<DatabasePrintTemplateRecord[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [remoteUnavailable, setRemoteUnavailable] = useState(false);

  const selectedTemplate = useMemo(() => templates.find((item) => item.id === selectedId), [selectedId, templates]);

  useEffect(() => {
    if (!open) return;
    const saved = readDatabasePrintTemplates(storage, storageKey);

    setTemplates(saved);
    setSelectedId((previous) => (saved.some((item) => item.id === previous) ? previous : saved[0]?.id || ''));
    setRemoteUnavailable(false);
    setError('');
    if (!databaseId || !context.workspaceId) return;

    let cancelled = false;

    void listRemoteDatabasePrintTemplates(context.workspaceId, databaseId)
      .then((remote) => {
        if (cancelled) return;

        const merged = mergeDatabasePrintTemplateRecords(saved, remote);
        setTemplates(merged);
        setSelectedId((previous) => (merged.some((item) => item.id === previous) ? previous : merged[0]?.id || ''));
      })
      .catch(() => {
        if (!cancelled) setRemoteUnavailable(true);
      });

    return () => {
      cancelled = true;
    };
  }, [context.workspaceId, databaseId, open, storage, storageKey]);

  if (!context?.databasePageId || !context.workspaceId || context.variant === UIVariant.Publish) return null;

  const printRow = async () => {
    if (!selectedTemplate || !row || !database || !databaseId || !context.workspaceId) {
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

      const template = await resolveDatabasePrintTemplateContent(selectedTemplate, async () => {
        if (!selectedTemplate.revision) return undefined;
        return (await getRemoteDatabasePrintTemplate(context.workspaceId, databaseId, selectedTemplate.id)).template;
      });

      const fieldValues = await buildDatabasePrintRowValues(template, database, row, context, currentUser, {
        checked: t('databasePrint.checkboxChecked'),
        unchecked: t('databasePrint.checkboxUnchecked'),
      });

      const pdfModule = await import('@/application/database-print-pdf');
      const bytes = await pdfModule.generateDatabaseRowPdf(template, fieldValues);
      const url = pdfModule.createPdfObjectUrl(bytes);

      tab.location.replace(url);
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setOpen(false);
    } catch (error) {
      tab.close();
      Log.error('[databasePrint] PDF generation failed', formatErrorForLogging(error));
      setError(remoteUnavailable ? t('databasePrint.remoteUnavailable') : t('databasePrint.generateFailed'));
    } finally {
      setGenerating(false);
    }
  };

  return (
    <>
      <Button
        aria-label={t('databasePrint.printRow')}
        className='row-peek-icon-button shrink-0'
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
                {templates.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {error ? (
            <p className='text-sm text-text-error' role='alert'>
              {error}
            </p>
          ) : null}
          {remoteUnavailable && templates.length > 0 ? (
            <p className='text-sm text-text-error' role='status'>
              {t('databasePrint.remoteUnavailable')}
            </p>
          ) : null}
          <div className='mt-4 flex justify-end gap-2'>
            <Button onClick={() => setOpen(false)} variant='outline'>
              {t('databasePrint.cancel')}
            </Button>
            <Button disabled={!selectedTemplate || generating} loading={generating} onClick={() => void printRow()}>
              {generating ? t('databasePrint.generatingPdf') : t('databasePrint.generatePdf')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
