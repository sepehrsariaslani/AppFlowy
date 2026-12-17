import { ArrowRight, FilePlus2, FileText, Info, LoaderCircle, Printer, Save } from 'lucide-react';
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
  const { t, i18n } = useTranslation();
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
        const language = (i18n.resolvedLanguage || i18n.language).toLowerCase().startsWith('fa') ? 'fa' : 'en';
        const labels = t('databasePrint.designerLabels', { returnObjects: true }) as unknown as Record<string, string>;

        frame.postMessage(
          { type: 'astryx-print-init', template: currentEditor.template, theme, mode, language, labels },
          window.location.origin,
        );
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
  }, [i18n.language, i18n.resolvedLanguage, t]);

  const beginNewTemplate = () => {
    if (!storage || !storageKey) {
      setError(t('databasePrint.personalStorageUnavailable'));
      return;
    }

    const now = Date.now();
    const template = createDefaultDatabasePrintTemplate(printableFields, {
      pageName: (number) => t('databasePrint.pageSchemaName', { number }),
      labelName: (field) => t('databasePrint.labelSchemaName', { name: field.name }),
      valueName: (field) => t('databasePrint.valueSchemaName', { name: field.name }),
    });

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
        fullScreen={Boolean(editor)}
        className={editor
          ? 'flex flex-col gap-0 overflow-hidden'
          : 'h-[min(88dvh,820px)] max-h-[88dvh] w-[min(94vw,900px)] overflow-hidden !p-0 sm:max-w-[900px]'}
        data-testid='database-print-templates-dialog'
      >
        {editor ? (
          <>
            <div className='grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-line-divider px-3 pe-14 py-2 sm:grid-cols-[minmax(0,1fr)_18rem_auto] sm:px-5 sm:pe-14'>
              <div className='flex min-w-0 items-center gap-2'>
                <DialogTitle className='shrink-0 truncate text-base'>{t('databasePrint.editorTitle')}</DialogTitle>
                <span
                  aria-label={t('databasePrint.designerLanguageNotice')}
                  className='shrink-0 text-text-tertiary'
                  role='note'
                  title={t('databasePrint.designerLanguageNotice')}
                >
                  <Info aria-hidden='true' className='h-4 w-4' />
                </span>
              </div>
              <DialogDescription className='sr-only'>{t('databasePrint.designerLanguageNotice')}</DialogDescription>
              <Input
                aria-label={t('databasePrint.templateName')}
                className='col-span-full h-10 w-full min-w-0 sm:col-span-1'
                data-testid='database-print-template-name'
                maxLength={120}
                onChange={(event) => setEditor((current) => current ? { ...current, name: event.target.value } : current)}
                value={editor.name}
              />
              <div className='col-start-2 row-start-1 flex shrink-0 items-center gap-2 sm:col-start-auto sm:row-start-auto'>
                <Button
                  className='h-10 gap-2 px-3 sm:px-4'
                  data-testid='database-print-template-save'
                  disabled={designerStatus !== 'ready' || isSaving}
                  onClick={saveTemplate}
                  size='sm'
                >
                  {isSaving ? <LoaderCircle aria-hidden='true' className='h-4 w-4 animate-spin' /> : <Save aria-hidden='true' className='h-4 w-4' />}
                  {t('databasePrint.saveTemplate')}
                </Button>
                <Button className='h-10 gap-2 px-3 sm:px-4' onClick={() => setEditor(null)} size='sm' variant='outline'>
                  <ArrowRight aria-hidden='true' className='h-4 w-4' />
                  {t('databasePrint.cancel')}
                </Button>
              </div>
            </div>
            <div className='flex shrink-0 items-start gap-2 border-b border-line-divider bg-surface-layer-01 px-3 py-2 text-xs text-text-secondary sm:items-center sm:px-5'>
              <Info aria-hidden='true' className='mt-0.5 h-4 w-4 shrink-0 sm:mt-0' />
              <p className='line-clamp-2 min-w-0' title={t('databasePrint.fieldBindingNotice')}>
                {t('databasePrint.fieldBindingNotice')}
              </p>
            </div>
            {error ? <p className='shrink-0 px-4 pt-2 text-sm text-text-error' role='alert'>{error}</p> : null}
            {designerError ? <p className='shrink-0 px-4 pt-2 text-sm text-text-error' role='alert'>{designerError}</p> : null}
            <div className='relative min-h-0 flex-1 bg-surface-layer-01'>
              <iframe
                ref={iframeRef}
                key={`${editor.id || 'new'}:${editor.createdAt}`}
                title={t('databasePrint.editorTitle')}
                src='/astryx-print-editor/index.html'
                className='h-full min-h-0 w-full overflow-hidden border-0 bg-surface-layer-01'
                data-testid='database-print-designer-frame'
              />
              {designerStatus === 'loading' ? (
                <div className='absolute inset-0 flex items-center justify-center bg-surface-primary/90 text-sm text-text-secondary'>
                  {t('databasePrint.loadingDesigner')}
                </div>
              ) : null}
            </div>
          </>
        ) : (
          <div className='flex min-h-0 flex-col'>
            <div className='flex shrink-0 items-start justify-between gap-4 border-b border-line-divider px-5 py-5 sm:px-7'>
              <div className='flex min-w-0 items-start gap-3'>
                <span className='flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-layer-01 text-icon-primary'>
                  <Printer aria-hidden='true' className='h-5 w-5' />
                </span>
                <DialogHeader className='mb-0 min-w-0 gap-1'>
                  <DialogTitle className='text-lg'>{t('databasePrint.settingsTitle')}</DialogTitle>
                  <DialogDescription className='text-sm leading-6 text-text-secondary'>
                    {t('databasePrint.settingsDescription')}
                  </DialogDescription>
                </DialogHeader>
              </div>
              {templates.length > 0 ? (
                <Button
                  className='min-h-10 shrink-0 gap-2'
                  data-testid='database-print-template-create'
                  disabled={!storage || !storageKey || templates.length >= DATABASE_PRINT_TEMPLATES_LIMIT}
                  onClick={beginNewTemplate}
                >
                  <FilePlus2 aria-hidden='true' className='h-4 w-4' />
                  {t('databasePrint.createTemplate')}
                </Button>
              ) : null}
            </div>
            <div className='min-h-0 overflow-y-auto p-4 sm:p-6'>
              <div className='mb-4 flex items-start gap-2 rounded-lg bg-surface-layer-01 px-3 py-2.5 text-sm text-text-secondary'>
                <FileText aria-hidden='true' className='mt-0.5 h-4 w-4 shrink-0' />
                <p>{t('databasePrint.supportedTypesNotice')}</p>
              </div>
              {!storage || !storageKey ? (
                <p className='mb-4 rounded-lg bg-surface-layer-01 px-3 py-2 text-sm text-text-error' role='alert'>
                  {t('databasePrint.personalStorageUnavailable')}
                </p>
              ) : null}
              {error ? <p className='mb-4 text-sm text-text-error' role='alert'>{error}</p> : null}
              {templates.length === 0 ? (
                <div className='flex flex-col items-center rounded-2xl border border-dashed border-line-divider bg-surface-layer-01/50 px-6 py-10 text-center sm:py-12'>
                  <span className='mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-primary text-icon-primary shadow-sm'>
                    <FilePlus2 aria-hidden='true' className='h-6 w-6' />
                  </span>
                  <p className='max-w-md text-sm leading-6 text-text-secondary'>{t('databasePrint.noTemplates')}</p>
                  <Button
                    className='mt-5 min-h-11 gap-2 px-5'
                    data-testid='database-print-template-create'
                    disabled={!storage || !storageKey}
                    onClick={beginNewTemplate}
                  >
                    <FilePlus2 aria-hidden='true' className='h-4 w-4' />
                    {t('databasePrint.createTemplate')}
                  </Button>
                </div>
              ) : (
                <div className='grid gap-3 sm:grid-cols-2'>
                  {templates.map((item) => (
                    <article className='rounded-xl border border-line-divider bg-surface-primary p-4 transition-colors hover:bg-surface-layer-01' key={item.id}>
                      <div className='flex min-w-0 items-start gap-3'>
                        <span className='flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-layer-01 text-icon-primary'>
                          <FileText aria-hidden='true' className='h-5 w-5' />
                        </span>
                        <div className='min-w-0 flex-1'>
                          <p className='truncate font-medium text-text-primary'>{item.name}</p>
                          <p className='mt-1 line-clamp-2 text-xs leading-5 text-text-tertiary'>{t('databasePrint.savedLocally')}</p>
                        </div>
                      </div>
                      {deleteConfirmId === item.id ? (
                        <div className='mt-4 space-y-3 rounded-lg bg-surface-layer-01 p-3' role='alert'>
                          <p className='text-sm text-text-secondary'>{t('databasePrint.deleteConfirm')}</p>
                          <div className='flex items-center gap-2'>
                            <Button className='min-h-10' onClick={() => deleteTemplate(item.id)} size='sm' variant='destructive'>
                              {t('databasePrint.delete')}
                            </Button>
                            <Button className='min-h-10' onClick={() => setDeleteConfirmId(null)} size='sm' variant='outline'>
                              {t('databasePrint.cancel')}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className='mt-4 flex items-center gap-2 border-t border-line-divider pt-3'>
                          <Button
                            className='min-h-10 flex-1 gap-2'
                            data-testid={`database-print-template-edit-${item.id}`}
                            onClick={() => beginEditTemplate(item)}
                            size='sm'
                            variant='outline'
                          >
                            <FileText aria-hidden='true' className='h-4 w-4' />
                            {t('databasePrint.editTemplate')}
                          </Button>
                          <Button className='min-h-10 px-3' onClick={() => setDeleteConfirmId(item.id)} size='sm' variant='ghost'>
                            {t('databasePrint.delete')}
                          </Button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
              {templates.length >= DATABASE_PRINT_TEMPLATES_LIMIT ? (
                <p className='mt-4 text-sm text-text-secondary'>{t('databasePrint.templateLimitReached')}</p>
              ) : null}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
