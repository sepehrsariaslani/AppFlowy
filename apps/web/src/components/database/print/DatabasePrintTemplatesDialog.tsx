import { FilePlus2, FileText, Printer } from 'lucide-react';
import { nanoid } from 'nanoid';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as Y from 'yjs';

import type { PrintFieldSource, PrintSourceCatalog, PrintSubtableSource } from '@/app/canvas-editor/contracts';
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
import {
  createRemoteDatabasePrintTemplate,
  deleteRemoteDatabasePrintTemplate,
  getRemoteDatabasePrintTemplate,
  listRemoteDatabasePrintTemplates,
  mergeDatabasePrintTemplateRecords,
  updateRemoteDatabasePrintTemplate,
} from '@/application/database-print-template-api';
import type { DatabasePrintTemplate, DatabasePrintTemplateRecord } from '@/application/database-print-templates';
import { FieldType, useDatabase, useDatabaseContext } from '@/application/database-yjs';
import { readRelatedSubtable, readRelatedSubtableFields } from '@/application/database-yjs/related-subtables';
import { AccessLevel, YjsDatabaseKey, YjsEditorKey } from '@/application/types';
import type { YDatabase } from '@/application/types';
import { useCurrentUserOptional } from '@/components/main/app.hooks';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

import type { Template } from '@pdfme/common';

import DatabasePrintPresetGallery from './DatabasePrintPresetGallery';

type EditorState = {
  id: string | null;
  name: string;
  template: Template;
  createdAt: number;
};

type DesignerStatus = 'loading' | 'ready' | 'error';

function printablePropertyFields(database: ReturnType<typeof useDatabase>) {
  const result: { id: string; name: string; type: FieldType }[] = [];

  database?.get(YjsDatabaseKey.fields)?.forEach((field, id) => {
    const type = Number(field.get(YjsDatabaseKey.type)) as FieldType;

    if (DATABASE_PRINTABLE_FIELD_TYPES.has(type)) {
      result.push({ id, name: String(field.get(YjsDatabaseKey.name) || id), type });
    }
  });

  return result;
}

function readDescription(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export default function DatabasePrintTemplatesDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const translationRef = useRef({
    t,
    language: (i18n.resolvedLanguage || i18n.language).toLowerCase().startsWith('fa') ? 'fa' : 'en',
  });
  const context = useDatabaseContext();
  const database = useDatabase();
  const currentUser = useCurrentUserOptional();
  const databaseId = database?.get(YjsDatabaseKey.id) || context.databasePageId;
  const storageKey = databasePrintTemplatesStorageKey(context.workspaceId, currentUser?.uid, databaseId);
  const assetStorageKeyRef = useRef<string | null>(null);

  assetStorageKeyRef.current = storageKey ? `${storageKey}:assets` : null;
  const storage = getDatabasePrintTemplateStorage();
  const [templates, setTemplates] = useState<DatabasePrintTemplateRecord[]>([]);
  const [templateTab, setTemplateTab] = useState('personal');
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [designerStatus, setDesignerStatus] = useState<DesignerStatus>('loading');
  const [designerError, setDesignerError] = useState('');
  const [error, setError] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [remoteUnavailable, setRemoteUnavailable] = useState(false);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [sourceCatalog, setSourceCatalog] = useState<PrintSourceCatalog>({ fields: [], subtables: [], loading: false });
  const hostStateRef = useRef({ designerStatus, isSaving, error, designerError });
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const sourceCatalogRef = useRef(sourceCatalog);
  const editorRef = useRef<EditorState | null>(null);
  const saveTemplateRef = useRef<(() => Promise<void>) | null>(null);
  const saveInFlightRef = useRef(false);
  const pendingTemplateRequestRef = useRef<{
    requestId: string;
    resolve: (template: Template) => void;
    reject: () => void;
    timeoutId: number;
  } | null>(null);

  editorRef.current = editor;
  sourceCatalogRef.current = sourceCatalog;
  translationRef.current = {
    t,
    language: (i18n.resolvedLanguage || i18n.language).toLowerCase().startsWith('fa') ? 'fa' : 'en',
  };
  hostStateRef.current = { designerStatus, isSaving, error, designerError };

  const printableFields = useMemo(() => printablePropertyFields(database), [database]);

  useEffect(() => {
    if (!open || !database) return;

    let cancelled = false;
    const fields: PrintFieldSource[] = [];
    const related: { fieldId: string; targetId: string; name: string }[] = [];
    const databaseDescription = readDescription((database as unknown as Y.Map<unknown>).get(YjsDatabaseKey.description));

    if (databaseDescription) {
      fields.push({ id: '$database', name: t('databasePrint.databaseDescription'), kind: 'database-description' });
    }

    database.get(YjsDatabaseKey.fields)?.forEach((field, fieldId) => {
      const fieldType = Number(field.get(YjsDatabaseKey.type)) as FieldType;
      const name = String(field.get(YjsDatabaseKey.name) || fieldId);
      const description = readDescription((field as unknown as Y.Map<unknown>).get(YjsDatabaseKey.description));

      if (DATABASE_PRINTABLE_FIELD_TYPES.has(fieldType)) {
        fields.push({ id: fieldId, fieldId, name, kind: 'field' });
      }

      if (description) {
        fields.push({ id: `description:${fieldId}`, fieldId, name, kind: 'field-description', group: name });
      }

      const targetId = readRelatedSubtable(field);

      if (targetId) related.push({ fieldId, targetId, name });
    });

    setSourceCatalog({ fields, subtables: [], loading: related.length > 0 });

    void Promise.all(related.map(async (relation) => {
      if (!context.getViewIdFromDatabaseId || !context.loadView || !context.loadViewMeta) return null;

      const baseViewId = await context.getViewIdFromDatabaseId(relation.targetId);

      if (!baseViewId) return null;

      const [targetDoc, viewMeta] = await Promise.all([
        context.loadView(baseViewId, false, false, {
          databaseId: relation.targetId,
          databaseMetadataOnly: true,
        }),
        context.loadViewMeta(baseViewId, undefined, { authoritative: true }),
      ]);
      const targetDatabase = targetDoc?.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase | undefined;

      if (!targetDatabase || targetDatabase.get(YjsDatabaseKey.id) !== relation.targetId ||
        viewMeta?.view_id !== baseViewId ||
        (viewMeta.workspace_id && viewMeta.workspace_id !== context.workspaceId) ||
        (viewMeta.access_level ?? AccessLevel.ReadOnly) < AccessLevel.ReadOnly) return null;

      const subtableFields: PrintSubtableSource['fields'] = [];
      const targetFields = targetDatabase.get(YjsDatabaseKey.fields);

      targetFields?.forEach((field, fieldId) => {
        const type = Number(field.get(YjsDatabaseKey.type)) as FieldType;
        const name = String(field.get(YjsDatabaseKey.name) || fieldId);

        if (DATABASE_PRINTABLE_FIELD_TYPES.has(type)) {
          subtableFields.push({ id: fieldId, name, source: 'database' });
        }

        const description = readDescription((field as unknown as Y.Map<unknown>).get(YjsDatabaseKey.description));

        if (description) {
          fields.push({
            id: `related-description:${relation.fieldId}:${fieldId}`,
            name: `${relation.name} · ${name}`,
            kind: 'related-description',
            relationFieldId: relation.fieldId,
            fieldId,
          });
        }
      });

      const targetDescription = readDescription((targetDatabase as unknown as Y.Map<unknown>).get(YjsDatabaseKey.description));

      if (targetDescription) {
        fields.push({
          id: `related-description:${relation.fieldId}:$database`,
          name: `${relation.name} · ${t('databasePrint.databaseDescription')}`,
          kind: 'related-description',
          relationFieldId: relation.fieldId,
          fieldId: '$database',
        });
      }

      readRelatedSubtableFields(database.get(YjsDatabaseKey.fields)?.get(relation.fieldId)).forEach((localField) => {
        subtableFields.push({ id: localField.id, name: localField.name, source: 'local' });
      });

      return {
        relationFieldId: relation.fieldId,
        name: relation.name,
        targetName: String(viewMeta.name || relation.targetId),
        fields: subtableFields,
      } satisfies PrintSubtableSource;
    })).then((loaded) => {
      if (cancelled) return;
      const subtables = loaded.filter((source): source is PrintSubtableSource => source !== null);
      const warning = related.length > subtables.length ? t('databasePrint.subtableSourceUnavailable') : undefined;

      setSourceCatalog({ fields, subtables, loading: false, ...(warning ? { warning } : {}) });
    }).catch(() => {
      if (cancelled) return;
      setSourceCatalog({
        fields,
        subtables: [],
        loading: false,
        warning: t('databasePrint.subtableSourceUnavailable'),
      });
    });

    return () => { cancelled = true; };
  }, [context, database, open, t]);

  useEffect(() => {
    if (!open) return;
    const localTemplates = readDatabasePrintTemplates(storage, storageKey);

    setTemplates(localTemplates);
    setRemoteUnavailable(false);
    setLoadingTemplates(Boolean(databaseId && context.workspaceId));
    setTemplateTab('personal');
    setEditor(null);
    setError('');
    setDeleteConfirmId(null);
    if (!databaseId || !context.workspaceId) return;

    let cancelled = false;

    void listRemoteDatabasePrintTemplates(context.workspaceId, databaseId).then((remote) => {
      if (cancelled) return;
      setTemplates(mergeDatabasePrintTemplateRecords(localTemplates, remote));
      setLoadingTemplates(false);
    }).catch(() => {
      if (!cancelled) {
        setRemoteUnavailable(true);
        setLoadingTemplates(false);
      }
    });

    return () => { cancelled = true; };
  }, [context.workspaceId, databaseId, open, storage, storageKey]);

  useEffect(() => {
    const handleEditorMessage = (event: MessageEvent<unknown>) => {
      const frame = iframeRef.current?.contentWindow;
      const currentEditor = editorRef.current;

      if (!isTrustedPrintEditorMessage(event, frame, window.location.origin) || !frame || !currentEditor) return;
      if (typeof event.data !== 'object' || event.data === null || !('type' in event.data)) return;

      const message = event.data as { type: string; template?: unknown; requestId?: unknown; name?: unknown };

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
        const { t: translate, language } = translationRef.current;
        const labels = translate('databasePrint.designerLabels', { returnObjects: true }) as unknown as Record<string, string>;
        const editorLabels = translate('databasePrint.editorLabels', { returnObjects: true }) as unknown as Record<string, string>;
        const chrome = {
          title: translate('databasePrint.editorTitle'),
          designerLanguageNotice: translate('databasePrint.designerLanguageNotice'),
          fieldBindingNotice: translate('databasePrint.fieldBindingNotice'),
          templateName: translate('databasePrint.templateName'),
          saveTemplate: translate('databasePrint.saveTemplate'),
          cancel: translate('databasePrint.cancel'),
          loadingDesigner: translate('databasePrint.loadingDesigner'),
        };
        const hostState = { name: currentEditor.name, ...hostStateRef.current };

        frame.postMessage(
          {
            type: 'astryx-print-init',
            template: currentEditor.template,
            theme,
            mode,
            language,
            labels,
            editorLabels,
            assetStorageKey: assetStorageKeyRef.current,
            catalog: sourceCatalogRef.current,
            chrome,
            hostState,
          },
          window.location.origin,
        );
        return;
      }

      if (message.type === 'astryx-print-host-state') {
        const hostState = { name: editorRef.current?.name || '', ...hostStateRef.current };

        frame.postMessage({ type: 'astryx-print-host-state', hostState }, window.location.origin);
        return;
      }

      if (message.type === 'astryx-print-name-change' && typeof message.name === 'string' && message.name.length <= 120) {
        setEditor((current) => current ? { ...current, name: message.name as string } : current);
        return;
      }

      if (message.type === 'astryx-print-save') {
        void saveTemplateRef.current?.();
        return;
      }

      if (message.type === 'astryx-print-cancel') {
        setEditor(null);
        return;
      }

      if (message.type === 'astryx-print-loaded') {
        setDesignerStatus('ready');
        setDesignerError('');
        return;
      }

      if (message.type === 'astryx-print-error') {
        setDesignerStatus('error');
        setDesignerError(translationRef.current.t('databasePrint.designerLoadFailed'));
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
  }, []);

  useEffect(() => {
    const frame = iframeRef.current?.contentWindow;

    if (!frame || !editor) return;
    frame.postMessage({
      type: 'astryx-print-host-state',
      hostState: { name: editor.name, designerStatus, isSaving, error, designerError },
    }, window.location.origin);
  }, [designerError, designerStatus, editor, error, isSaving]);

  useEffect(() => {
    const frame = iframeRef.current?.contentWindow;

    if (!frame || !editor) return;
    frame.postMessage({ type: 'astryx-print-catalog', catalog: sourceCatalog }, window.location.origin);
  }, [editor, sourceCatalog]);

  const beginNewTemplate = () => {
    if (!databaseId || !context.workspaceId) {
      setError(t('databasePrint.saveFailed'));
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

  const beginEditTemplate = async (item: DatabasePrintTemplateRecord) => {
    setDesignerStatus('loading');
    setDesignerError('');
    setError('');

    try {
      const current = item.revision && databaseId && context.workspaceId
        ? await getRemoteDatabasePrintTemplate(context.workspaceId, databaseId, item.id)
        : item;

      if (!current.template) throw new Error('print_template_content_missing');
      setEditor({ id: item.id, name: current.name, template: current.template, createdAt: current.createdAt });
      setTemplates((previous) => previous.map((entry) => entry.id === item.id ? { ...current } : entry));
    } catch {
      setError(t(item.template ? 'databasePrint.loadRemoteFailed' : 'databasePrint.loadFailed'));
      if (item.template) setEditor({ id: item.id, name: item.name, template: item.template, createdAt: item.createdAt });
    }
  };

  const beginPreset = (name: string, template: Template) => {
    if (!databaseId || !context.workspaceId || templates.length >= DATABASE_PRINT_TEMPLATES_LIMIT) return;
    setDesignerStatus('loading');
    setDesignerError('');
    setError('');
    setEditor({ id: null, name, template, createdAt: Date.now() });
  };

  const saveTemplate = async () => {
    if (!databaseId || !context.workspaceId || !editor || designerStatus !== 'ready' || saveInFlightRef.current) return;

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
      const nextItem: DatabasePrintTemplate = {
        id,
        name,
        template,
        createdAt: previous?.createdAt || editor.createdAt,
        updatedAt: now,
      };
      let remoteRevision: number | undefined;

      try {
        const remote = previous?.revision
          ? await updateRemoteDatabasePrintTemplate(context.workspaceId, databaseId, nextItem, previous.revision)
          : await createRemoteDatabasePrintTemplate(context.workspaceId, databaseId, nextItem);

        remoteRevision = remote.revision;
        setRemoteUnavailable(false);
      } catch {
        setRemoteUnavailable(false);
      }

      const savedItem: DatabasePrintTemplate & { revision?: number } = {
        ...nextItem,
        ...(remoteRevision === undefined ? {} : { revision: remoteRevision }),
      };
      const cached = templates.filter((item): item is DatabasePrintTemplateRecord & { template: Template } => Boolean(item.template))
        .map((item) => item.id === id ? savedItem : item);

      if (!cached.some((item) => item.id === id)) cached.push(savedItem);
      const localSaved = writeDatabasePrintTemplates(storage, storageKey, cached);

      if (remoteRevision === undefined && !localSaved) {
        setError(t('databasePrint.saveFailed'));
        return;
      }

      setTemplates((current) => [savedItem, ...current.filter((item) => item.id !== id)]);
      setEditor(null);
      setTemplateTab('personal');
      setError(remoteRevision === undefined ? t('databasePrint.savedLocallyOnly') : '');
    } catch {
      setError(t('databasePrint.saveFailed'));
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  };

  saveTemplateRef.current = saveTemplate;

  const deleteTemplate = async (id: string) => {
    const item = templates.find((entry) => entry.id === id);

    if (!item) return;

    if (item.revision && databaseId && context.workspaceId) {
      try {
        await deleteRemoteDatabasePrintTemplate(context.workspaceId, databaseId, id, item.revision);
      } catch {
        setError(t('databasePrint.deleteRemoteFailed'));
        return;
      }
    }

    const next = templates.filter((entry) => entry.id !== id)
      .filter((entry): entry is DatabasePrintTemplateRecord & { template: Template } => Boolean(entry.template));

    writeDatabasePrintTemplates(storage, storageKey, next);

    setTemplates((current) => current.filter((entry) => entry.id !== id));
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
            <DialogHeader className='sr-only'>
              <DialogTitle>{t('databasePrint.editorTitle')}</DialogTitle>
              <DialogDescription>{t('databasePrint.designerLanguageNotice')}</DialogDescription>
            </DialogHeader>
            <iframe
              ref={iframeRef}
              key={`${editor.id || 'new'}:${editor.createdAt}`}
              title={t('databasePrint.editorTitle')}
              src='/astryx-print-editor/index.html'
              className='h-full min-h-0 w-full flex-1 overflow-hidden border-0 bg-surface-layer-01'
              data-testid='database-print-designer-frame'
            />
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
              {templates.length > 0 && templateTab === 'personal' ? (
                <Button
                  className='min-h-10 shrink-0 gap-2'
                  data-testid='database-print-template-create'
                  disabled={loadingTemplates || !databaseId || !context.workspaceId || templates.length >= DATABASE_PRINT_TEMPLATES_LIMIT}
                  onClick={beginNewTemplate}
                >
                  <FilePlus2 aria-hidden='true' className='h-4 w-4' />
                  {t('databasePrint.createTemplate')}
                </Button>
              ) : null}
            </div>
            <Tabs value={templateTab} onValueChange={setTemplateTab} className='flex min-h-0 flex-col gap-0'>
              <TabsList aria-label={t('databasePrint.settingsTitle')} className='mx-5 mt-3 shrink-0 border-b border-line-divider'>
                <TabsTrigger value='personal'>{t('databasePrint.presets.personalTab')}</TabsTrigger>
                <TabsTrigger value='defaults'>{t('databasePrint.presets.defaultsTab')}</TabsTrigger>
              </TabsList>
            <TabsContent value='personal' className='min-h-0 overflow-y-auto p-4 sm:p-6'>
              <div className='mb-4 flex items-start gap-2 rounded-lg bg-surface-layer-01 px-3 py-2.5 text-sm text-text-secondary'>
                <FileText aria-hidden='true' className='mt-0.5 h-4 w-4 shrink-0' />
                <p>{t('databasePrint.supportedTypesNotice')}</p>
              </div>
              {!databaseId || !context.workspaceId ? (
                <p className='mb-4 rounded-lg bg-surface-layer-01 px-3 py-2 text-sm text-text-error' role='alert'>
                  {t('databasePrint.accountStorageUnavailable')}
                </p>
              ) : null}
              {remoteUnavailable ? (
                <p className='mb-4 rounded-lg bg-surface-layer-01 px-3 py-2 text-sm text-text-error' role='alert'>
                  {t('databasePrint.remoteUnavailable')}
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
                    disabled={loadingTemplates || !databaseId || !context.workspaceId}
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
                          <p className='mt-1 line-clamp-2 text-xs leading-5 text-text-tertiary'>
                            {item.revision ? t('databasePrint.savedToAccount') : t('databasePrint.savedLocally')}
                          </p>
                        </div>
                      </div>
                      {deleteConfirmId === item.id ? (
                        <div className='mt-4 space-y-3 rounded-lg bg-surface-layer-01 p-3' role='alert'>
                          <p className='text-sm text-text-secondary'>{t('databasePrint.deleteConfirm')}</p>
                          <div className='flex items-center gap-2'>
                            <Button className='min-h-10' disabled={loadingTemplates} onClick={() => void deleteTemplate(item.id)} size='sm' variant='destructive'>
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
                            disabled={loadingTemplates}
                            onClick={() => void beginEditTemplate(item)}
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
            </TabsContent>
            <TabsContent value='defaults' className='min-h-0 overflow-y-auto p-4 sm:p-6'>
              <DatabasePrintPresetGallery fields={printableFields} subtables={sourceCatalog.subtables}
                disabled={loadingTemplates || !databaseId || !context.workspaceId || templates.length >= DATABASE_PRINT_TEMPLATES_LIMIT} onUse={beginPreset} />
              {templates.length >= DATABASE_PRINT_TEMPLATES_LIMIT && <p className='mt-3 text-sm text-text-secondary'>
                {t('databasePrint.templateLimitReached')}
              </p>}
            </TabsContent>
            </Tabs>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
