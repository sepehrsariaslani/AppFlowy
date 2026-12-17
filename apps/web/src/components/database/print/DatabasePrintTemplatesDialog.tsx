import { nanoid } from 'nanoid';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { isTrustedPrintEditorMessage, readDatabasePrintTemplate } from '@/application/database-print-template-bridge';
import {
  createDefaultDatabasePrintTemplate,
  DATABASE_PRINTABLE_FIELD_TYPES,
  DATABASE_PRINT_TEMPLATES_LIMIT,
  databasePrintTemplatesStorageKey,
  getDatabasePrintTemplateStorage,
  readDatabasePrintTemplates,
  writeDatabasePrintTemplates,
} from '@/application/database-print-templates';
import { useDatabase, useDatabaseContext, usePropertiesSelector } from '@/application/database-yjs';
import { YjsDatabaseKey } from '@/application/types';
import { useCurrentUserOptional } from '@/components/main/app.hooks';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

import type { Template } from '@pdfme/common';

type EditorState = {
  id: string | null;
  name: string;
  template: Template;
  createdAt: number;
};

type DesignerStatus = 'loading' | 'ready' | 'error';

export default function DatabasePrintTemplatesDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const context = useDatabaseContext();
  const database = useDatabase();
  const currentUser = useCurrentUserOptional();
  const { properties } = usePropertiesSelector();
  const databaseId = database?.get(YjsDatabaseKey.id) || context.databasePageId;
  const storageKey = databasePrintTemplatesStorageKey(context.workspaceId, currentUser?.uid, databaseId);
  const storage = getDatabasePrintTemplateStorage();
  const [templates, setTemplates] = useState<ReturnType<typeof readDatabasePrintTemplates>>([]);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [designerStatus, setDesignerStatus] = useState<DesignerStatus>('loading');
  const [designerError, setDesignerError] = useState('');
  const [error, setError] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const editorRef = useRef<EditorState | null>(null);
  const saveInFlightRef = useRef(false);
  const pendingTemplateRequestRef = useRef<{
    requestId: string;
    resolve: (template: Template) => void;
    reject: () => void;
    timeoutId: number;
  } | null>(null);

  editorRef.current = editor;

  const printableFields = useMemo(() => properties
    .filter((property) => property.visible && DATABASE_PRINTABLE_FIELD_TYPES.has(property.type))
    .map((property) => ({ id: property.id, name: property.name || property.id, type: property.type })), [properties]);

  useEffect(() => {
    if (!open) return;
    setTemplates(readDatabasePrintTemplates(storage, storageKey));
    setEditor(null);
    setError('');
    setDeleteConfirmId(null);
  }, [open, storage, storageKey]);

  useEffect(() => {
    const handleEditorMessage = (event: MessageEvent<unknown>) => {
      const frame = iframeRef.current?.contentWindow;
      const currentEditor = editorRef.current;

      if (!isTrustedPrintEditorMessage(event, frame, window.location.origin) || !frame || !currentEditor) return;
      if (typeof event.data !== 'object' || event.data === null || !('type' in event.data)) return;

      const message = event.data as { type: string; template?: unknown; requestId?: unknown };

      if (message.type === 'astryx-print-ready') {
        const computed = getComputedStyle(document.documentElement);
        const primary = computed.getPropertyValue('--primary').trim();
        const surface = computed.getPropertyValue('--bg-body').trim();
        const foreground = computed.getPropertyValue('--text-primary').trim();
        const theme = {
          ...(primary ? { colorPrimary: primary.includes(' ') ? `hsl(${primary})` : primary } : {}),
          ...(surface ? { colorBgBase: surface } : {}),
          ...(foreground ? { colorText: foreground } : {}),
        };
        const mode = document.documentElement.getAttribute('data-dark-mode') === 'true' ? 'dark' : 'light';

        frame.postMessage({ type: 'astryx-print-init', template: currentEditor.template, theme, mode }, window.location.origin);
        return;
      }

      if (message.type === 'astryx-print-loaded') {
        setDesignerStatus('ready');
        setDesignerError('');
        return;
      }

      if (message.type === 'astryx-print-error') {
        setDesignerStatus('error');
        setDesignerError(t('databasePrint.designerLoadFailed'));
        return;
      }

      if (message.type === 'astryx-print-current-template' && typeof message.requestId === 'string') {
        const template = readDatabasePrintTemplate(message.template);
        const pending = pendingTemplateRequestRef.current;

        if (!template || !pending || pending.requestId !== message.requestId) return;
        window.clearTimeout(pending.timeoutId);
        pendingTemplateRequestRef.current = null;
        pending.resolve(template);
      }
    };

    window.addEventListener('message', handleEditorMessage);

    return () => {
      window.removeEventListener('message', handleEditorMessage);
      const pending = pendingTemplateRequestRef.current;

      if (pending) {
        window.clearTimeout(pending.timeoutId);
        pending.reject();
        pendingTemplateRequestRef.current = null;
      }
    };
  }, [t]);

  const beginNewTemplate = () => {
    if (!storage || !storageKey) {
      setError(t('databasePrint.personalStorageUnavailable'));
      return;
    }

    const now = Date.now();
    const template = createDefaultDatabasePrintTemplate(printableFields);

    setDesignerStatus('loading');
    setDesignerError('');
    setEditor({ id: null, name: t('databasePrint.defaultTemplateName'), template, createdAt: now });
  };

  const beginEditTemplate = (item: (typeof templates)[number]) => {
    setDesignerStatus('loading');
    setDesignerError('');
    setEditor({ id: item.id, name: item.name, template: item.template, createdAt: item.createdAt });
  };

  const saveTemplate = async () => {
    if (!storage || !storageKey || !editor || designerStatus !== 'ready' || saveInFlightRef.current) return;

    const name = editor.name.trim();

    if (!name) {
      setError(t('databasePrint.templateNameRequired'));
      return;
    }

    const frame = iframeRef.current?.contentWindow;

    if (!frame) return;

    saveInFlightRef.current = true;
    setIsSaving(true);

    try {
      const requestId = nanoid();
      const template = await new Promise<Template>((resolve, reject) => {
        const timeoutId = window.setTimeout(() => {
          pendingTemplateRequestRef.current = null;
          reject();
        }, 2000);

        pendingTemplateRequestRef.current = { requestId, resolve, reject, timeoutId };
        frame.postMessage({ type: 'astryx-print-get-template', requestId }, window.location.origin);
      });
      const now = Date.now();
      const id = editor.id || nanoid();
      const previous = templates.find((item) => item.id === id);
      const nextItem = {
        id,
        name,
        template,
        createdAt: previous?.createdAt || editor.createdAt,
        updatedAt: now,
      };
      const next = previous
        ? templates.map((item) => item.id === id ? nextItem : item)
        : [...templates, nextItem];

      if (!writeDatabasePrintTemplates(storage, storageKey, next)) {
        setError(t('databasePrint.saveFailed'));
        return;
      }

      setTemplates(next);
      setEditor(null);
      setError('');
    } catch {
      setError(t('databasePrint.saveFailed'));
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  };

  const deleteTemplate = (id: string) => {
    if (!storage || !storageKey) return;
    const next = templates.filter((item) => item.id !== id);

    if (!writeDatabasePrintTemplates(storage, storageKey, next)) {
      setError(t('databasePrint.saveFailed'));
      return;
    }

    setTemplates(next);
    setDeleteConfirmId(null);
    setError('');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir='rtl'
        className={editor
          ? 'flex h-[min(94vh,1000px)] w-[min(96vw,1500px)] max-w-none flex-col gap-0 overflow-hidden p-0'
          : 'max-h-[86vh] w-[min(94vw,760px)] overflow-y-auto'}
        data-testid='database-print-templates-dialog'
      >
        {editor ? (
          <>
            <div className='flex flex-wrap items-center justify-between gap-3 border-b border-line-divider px-5 py-3'>
              <div className='min-w-0 flex-1'>
                <DialogTitle>{t('databasePrint.editorTitle')}</DialogTitle>
                <DialogDescription className='mt-1'>{t('databasePrint.designerLanguageNotice')}</DialogDescription>
              </div>
              <Input
                aria-label={t('databasePrint.templateName')}
                className='w-56'
                data-testid='database-print-template-name'
                maxLength={120}
                onChange={(event) => setEditor((current) => current ? { ...current, name: event.target.value } : current)}
                value={editor.name}
              />
              <Button
                data-testid='database-print-template-save'
                disabled={designerStatus !== 'ready' || isSaving}
                onClick={saveTemplate}
                size='sm'
              >
                {t('databasePrint.saveTemplate')}
              </Button>
              <Button onClick={() => setEditor(null)} size='sm' variant='outline'>
                {t('databasePrint.cancel')}
              </Button>
            </div>
            <p className='border-b border-line-divider bg-surface-layer-01 px-5 py-2 text-sm text-text-secondary'>
              {t('databasePrint.fieldBindingNotice')}
            </p>
            {error ? <p className='px-5 pt-2 text-sm text-text-error' role='alert'>{error}</p> : null}
            {designerError ? <p className='px-5 pt-2 text-sm text-text-error' role='alert'>{designerError}</p> : null}
            <div className='relative min-h-0 flex-1 p-3'>
              <iframe
                ref={iframeRef}
                key={`${editor.id || 'new'}:${editor.createdAt}`}
                title={t('databasePrint.editorTitle')}
                src='/astryx-print-editor/index.html'
                className='h-full min-h-[420px] w-full overflow-hidden rounded-md border-0'
              />
              {designerStatus === 'loading' ? (
                <div className='absolute inset-3 flex items-center justify-center rounded-md bg-surface-primary/90 text-sm text-text-secondary'>
                  {t('databasePrint.loadingDesigner')}
                </div>
              ) : null}
            </div>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{t('databasePrint.settingsTitle')}</DialogTitle>
              <DialogDescription>{t('databasePrint.settingsDescription')}</DialogDescription>
            </DialogHeader>
            <p className='mt-4 rounded-md bg-surface-layer-01 px-3 py-2 text-sm text-text-secondary'>
              {t('databasePrint.supportedTypesNotice')}
            </p>
            {!storage || !storageKey ? (
              <p className='mt-4 text-sm text-text-error' role='alert'>{t('databasePrint.personalStorageUnavailable')}</p>
            ) : null}
            {error ? <p className='mt-3 text-sm text-text-error' role='alert'>{error}</p> : null}
            {templates.length === 0 ? (
              <div className='my-6 rounded-lg border border-dashed border-line-divider p-6 text-center'>
                <p className='text-sm text-text-secondary'>{t('databasePrint.noTemplates')}</p>
                <Button className='mt-4' data-testid='database-print-template-create' disabled={!storage || !storageKey} onClick={beginNewTemplate}>
                  {t('databasePrint.createTemplate')}
                </Button>
              </div>
            ) : (
              <div className='my-4 space-y-2'>
                {templates.map((item) => (
                  <div className='flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line-divider p-3' key={item.id}>
                    <div className='min-w-0 flex-1'>
                      <p className='truncate font-medium text-text-primary'>{item.name}</p>
                      <p className='mt-1 text-xs text-text-tertiary'>{t('databasePrint.savedLocally')}</p>
                    </div>
                    {deleteConfirmId === item.id ? (
                      <div className='flex items-center gap-2' role='alert'>
                        <span className='text-sm text-text-secondary'>{t('databasePrint.deleteConfirm')}</span>
                        <Button onClick={() => deleteTemplate(item.id)} size='sm' variant='destructive'>{t('databasePrint.delete')}</Button>
                        <Button onClick={() => setDeleteConfirmId(null)} size='sm' variant='outline'>{t('databasePrint.cancel')}</Button>
                      </div>
                    ) : (
                      <div className='flex items-center gap-2'>
                        <Button data-testid={`database-print-template-edit-${item.id}`} onClick={() => beginEditTemplate(item)} size='sm' variant='outline'>
                          {t('databasePrint.editTemplate')}
                        </Button>
                        <Button onClick={() => setDeleteConfirmId(item.id)} size='sm' variant='ghost'>
                          {t('databasePrint.delete')}
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            {templates.length > 0 ? (
              <div>
                {templates.length >= DATABASE_PRINT_TEMPLATES_LIMIT ? <p className='mb-2 text-sm text-text-secondary'>{t('databasePrint.templateLimitReached')}</p> : null}
                <Button data-testid='database-print-template-create' disabled={!storage || !storageKey || templates.length >= DATABASE_PRINT_TEMPLATES_LIMIT} onClick={beginNewTemplate}>
                  {t('databasePrint.createTemplate')}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
