import { nanoid } from 'nanoid';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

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

type DesignerHandle = {
  getTemplate: () => Template;
};

type EditorState = {
  id: string | null;
  name: string;
  template: Template;
  createdAt: number;
};

type DesignerStatus = 'loading' | 'ready' | 'error';

function PdfmeDesignerCanvas({
  template,
  onReady,
  onChange,
  onStatus,
}: {
  template: Template;
  onReady: (designer: DesignerHandle) => void;
  onChange: (template: Template) => void;
  onStatus: (status: DesignerStatus) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onReadyRef = useRef(onReady);
  const onChangeRef = useRef(onChange);
  const onStatusRef = useRef(onStatus);

  onReadyRef.current = onReady;
  onChangeRef.current = onChange;
  onStatusRef.current = onStatus;

  useEffect(() => {
    let cancelled = false;
    let designer: (DesignerHandle & { destroy: () => void; onChangeTemplate: (callback: (next: Template) => void) => void }) | undefined;

    onStatusRef.current('loading');

    void Promise.all([
      import('@pdfme/ui'),
      import('@pdfme/schemas'),
      import('@/application/peyda-print-font'),
    ]).then(async ([ui, schemas, fontModule]) => {
      const fontData = await fontModule.loadPeydaPrintFont();

      if (cancelled || !containerRef.current) return;

      const font = {
        Peyda: { data: fontData, fallback: true },
        Roboto: { data: fontData },
      };
      const plugins = {
        ...schemas.builtInPlugins,
        image: schemas.image,
        qrcode: schemas.barcodes.qrcode,
        code128: schemas.barcodes.code128,
        line: schemas.line,
        rectangle: schemas.rectangle,
        ellipse: schemas.ellipse,
      };
      const computed = getComputedStyle(document.documentElement);
      const primary = computed.getPropertyValue('--primary').trim();
      const surface = computed.getPropertyValue('--bg-body').trim();
      const foreground = computed.getPropertyValue('--text-primary').trim();
      const themeToken = {
        ...(primary ? { colorPrimary: primary.includes(' ') ? `hsl(${primary})` : primary } : {}),
        ...(surface ? { colorBgBase: surface } : {}),
        ...(foreground ? { colorText: foreground } : {}),
      };

      designer = new ui.Designer({
        domContainer: containerRef.current,
        template,
        plugins,
        options: { font, lang: 'ar', theme: { token: themeToken }, sidebarOpen: true },
      });
      designer.onChangeTemplate((next) => onChangeRef.current(next));

      if (cancelled) {
        designer.destroy();
        return;
      }

      onReadyRef.current(designer);
      onStatusRef.current('ready');
    }).catch(() => {
      if (!cancelled) onStatusRef.current('error');
    });

    return () => {
      cancelled = true;
      designer?.destroy();
    };
  }, [template]);

  return <div ref={containerRef} className='h-full min-h-[420px] w-full overflow-hidden rounded-md' dir='rtl' lang='fa' />;
}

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
  const designerRef = useRef<DesignerHandle | null>(null);
  const changedTemplateRef = useRef<Template | null>(null);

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

  const beginNewTemplate = () => {
    if (!storage || !storageKey) {
      setError(t('databasePrint.personalStorageUnavailable'));
      return;
    }

    const now = Date.now();
    const template = createDefaultDatabasePrintTemplate(printableFields);

    changedTemplateRef.current = template;
    designerRef.current = null;
    setDesignerStatus('loading');
    setDesignerError('');
    setEditor({ id: null, name: t('databasePrint.defaultTemplateName'), template, createdAt: now });
  };

  const beginEditTemplate = (item: (typeof templates)[number]) => {
    changedTemplateRef.current = item.template;
    designerRef.current = null;
    setDesignerStatus('loading');
    setDesignerError('');
    setEditor({ id: item.id, name: item.name, template: item.template, createdAt: item.createdAt });
  };

  const saveTemplate = () => {
    if (!storage || !storageKey || !editor || !designerRef.current) return;

    const name = editor.name.trim();

    if (!name) {
      setError(t('databasePrint.templateNameRequired'));
      return;
    }

    const template = designerRef.current.getTemplate() || changedTemplateRef.current || editor.template;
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

  const onEditorTemplateChange = (next: Template) => {
    changedTemplateRef.current = next;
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
                disabled={designerStatus !== 'ready'}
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
              <PdfmeDesignerCanvas
                key={`${editor.id || 'new'}:${editor.createdAt}`}
                onChange={onEditorTemplateChange}
                onReady={(designer) => { designerRef.current = designer; }}
                onStatus={(status) => {
                  setDesignerStatus(status);
                  if (status === 'error') setDesignerError(t('databasePrint.designerLoadFailed'));
                  if (status === 'ready') setDesignerError('');
                }}
                template={editor.template}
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
