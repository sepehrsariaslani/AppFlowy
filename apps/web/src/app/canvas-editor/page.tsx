
import {
  Banner,
  Button,
  ButtonGroup,
  Card,
  FileInput,
  Heading,
  HStack,
  InfoTip,
  Layout,
  LayoutContent,
  LayoutHeader,
  NumberInput,
  Selector,
  Switch,
  Text,
  TextArea,
  TextInput,
  TreeList,
  VStack,
} from '@astryxdesign/core';
import { Theme } from '@astryxdesign/core/theme';
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, ArrowDown, ArrowUp, Barcode, Circle, Copy, FilePlus2, Image, Layers, Minus, MoveHorizontal, QrCode, Save, Space, Square, Table2, Trash2, Type, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { createPrintDesignerOptions, type PrintDesignerThemeTokens } from './designer-options';
import { FigmaLTheme } from './figmal-theme';
import { alignBoxes, anchorBoxes, canFitPage, reorderLayers, toggleLayerSelection, type AlignAction } from './geometry';
import { PRINT_ASSET_FILE_LIMIT, PRINT_ASSET_LIMIT, readPrintAssets, writePrintAssets, type PrintAsset } from './print-assets';

import type { PrintEditorLabels, PrintFieldSource, PrintSourceCatalog, PrintSubtableSource } from './contracts';
import type { Schema, Template } from '@pdfme/common';
import type { DesignerSelectedSchema, DesignerSelection } from '@pdfme/ui';
import type { MouseEvent } from 'react';

type EditorChrome = {
  title: string;
  designerLanguageNotice: string;
  fieldBindingNotice: string;
  templateName: string;
  saveTemplate: string;
  cancel: string;
  loadingDesigner: string;
};

type HostState = {
  name: string;
  designerStatus: 'loading' | 'ready' | 'error';
  isSaving: boolean;
  error: string;
  designerError: string;
};

type InitMessage = {
  type: 'astryx-print-init';
  template: Template;
  theme: PrintDesignerThemeTokens;
  mode: 'light' | 'dark';
  language: 'fa' | 'en';
  labels: Record<string, string>;
  editorLabels: PrintEditorLabels;
  assetStorageKey: string | null;
  catalog: PrintSourceCatalog;
  chrome: EditorChrome;
  hostState: HostState;
};

type DesignerHandle = {
  getTemplate: () => Template;
  destroy: () => void;
  onChangeTemplate: (callback: (next: Template) => void) => void;
  onChangeSelection: (callback: (selection: DesignerSelection) => void) => void;
  updateTemplate: (template: Template, options?: { page?: number }) => void;
  selectSchemas: (
    target: { pageIndex?: number; schemaIndex?: number; name?: string } | { pageIndex?: number; name?: string }[],
    options?: { pageIndex?: number }
  ) => void;
  getPageCursor: () => number;
  getTotalPages: () => number;
  onPageChange: (callback: (pageInfo: { currentPage: number; totalPages: number }) => void) => void;
  getSelection: () => DesignerSelection;
};

function sendToHost(message: Record<string, unknown>) {
  if (window.parent !== window) {
    window.parent.postMessage(message, window.location.origin);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isDesignerLabels(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((label) => typeof label === 'string');
}

function isEditorChrome(value: unknown): value is EditorChrome {
  return isRecord(value)
    && typeof value.title === 'string'
    && typeof value.designerLanguageNotice === 'string'
    && typeof value.fieldBindingNotice === 'string'
    && typeof value.templateName === 'string'
    && typeof value.saveTemplate === 'string'
    && typeof value.cancel === 'string'
    && typeof value.loadingDesigner === 'string';
}

function isHostState(value: unknown): value is HostState {
  return isRecord(value)
    && typeof value.name === 'string'
    && (value.designerStatus === 'loading' || value.designerStatus === 'ready' || value.designerStatus === 'error')
    && typeof value.isSaving === 'boolean'
    && typeof value.error === 'string'
    && typeof value.designerError === 'string';
}

function isPrintSourceCatalog(value: unknown): value is PrintSourceCatalog {
  if (!isRecord(value) || !Array.isArray(value.fields) || !Array.isArray(value.subtables) || typeof value.loading !== 'boolean') {
    return false;
  }

  return value.fields.every((item) => isRecord(item) && typeof item.id === 'string' && typeof item.name === 'string' &&
    typeof item.kind === 'string') && value.subtables.every((item) => isRecord(item) &&
    typeof item.relationFieldId === 'string' && typeof item.name === 'string' && typeof item.targetName === 'string' &&
    Array.isArray(item.fields) && item.fields.every((field) => isRecord(field) && typeof field.id === 'string' &&
      typeof field.name === 'string' && (field.source === 'database' || field.source === 'local')));
}

function isPrintEditorLabels(value: unknown): value is PrintEditorLabels {
  return isRecord(value) && Object.values(value).length > 0 && Object.values(value).every((label) => typeof label === 'string');
}

function randomSchemaName(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replaceAll('-', '')}`;
}

function triggerPdfmeControl(host: HTMLDivElement | null, selector: string) {
  host?.querySelector<HTMLButtonElement>(selector)?.click();
}

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState(value);

  useEffect(() => { setDraft(value); }, [value]);
  return <div className='print-editor-color-control'><TextInput label={label} value={draft} onChange={(next) => {
    setDraft(next);
    if (/^#[0-9a-f]{6}$/i.test(next)) onChange(next);
  }} /><input type='color' aria-label={label} value={/^#[0-9a-f]{6}$/i.test(draft) ? draft : '#ffffff'} onChange={(event) => { setDraft(event.target.value); onChange(event.target.value); }} /></div>;
}

function TableTextInput({ label, description, value, onCommit }: {
  label: string; description: string; value: string; onCommit: (value: string) => boolean | void;
}) {
  const [draft, setDraft] = useState(value);

  useEffect(() => { setDraft(value); }, [value]);
  return <TextArea label={label} description={description} value={draft} onChange={setDraft} onBlur={() => {
    if (onCommit(draft) === false) setDraft(value);
  }} />;
}

function LayerNameInput({ label, placeholder, value, onCommit }: {
  label: string; placeholder: string; value: string; onCommit: (name: string) => void;
}) {
  const [draft, setDraft] = useState(value);

  useEffect(() => { setDraft(value); }, [value]);
  return <TextInput label={label} placeholder={placeholder} value={draft} onChange={(name) => setDraft(name.slice(0, 120))} onBlur={() => {
    if (draft !== value) onCommit(draft);
  }} />;
}

function parseTableRows(content: unknown): string[][] {
  try {
    const rows: unknown = JSON.parse(typeof content === 'string' ? content : '[]');

    return Array.isArray(rows) ? rows.filter(Array.isArray).map((row) => row.map(String)) : [];
  } catch { return []; }
}

function normalizeTableRows(rows: string[][], columns: number): string[][] {
  return rows.map((row) => Array.from({ length: columns }, (_, index) => row[index] ?? ''));
}

function tableSchemaForSubtable(source: PrintSubtableSource, fields: PrintSubtableSource['fields']): Schema {
  const columnWidth = fields.length ? 100 / fields.length : 100;

  return {
    name: randomSchemaName('af_subtable'),
    type: 'table',
    position: { x: 14, y: 30 },
    width: 182,
    height: 24,
    content: JSON.stringify([fields.map((field) => field.name)]),
    showHead: true,
    repeatHead: true,
    head: fields.map((field) => field.name),
    headWidthPercentages: fields.map(() => columnWidth),
    tableStyles: { borderColor: '#B9C1CA', borderWidth: 0.25 },
    headStyles: {
      fontName: 'Peyda', alignment: 'right', verticalAlignment: 'middle', fontSize: 9, lineHeight: 1.15,
      characterSpacing: 0, fontColor: '#222222', backgroundColor: '#E8EDF2', borderColor: '#B9C1CA',
      borderWidth: { top: 0, right: 0, bottom: 0, left: 0 }, padding: { top: 2, right: 2, bottom: 2, left: 2 },
    },
    bodyStyles: {
      fontName: 'Peyda', alignment: 'right', verticalAlignment: 'middle', fontSize: 9, lineHeight: 1.15,
      characterSpacing: 0, fontColor: '#222222', backgroundColor: '#FFFFFF', alternateBackgroundColor: '#F6F8FA',
      borderColor: '#D5DBE1', borderWidth: { top: 0.15, right: 0.15, bottom: 0.15, left: 0.15 },
      padding: { top: 2, right: 2, bottom: 2, left: 2 },
    },
    columnStyles: {},
    appflowySubtableBinding: {
      relationFieldId: source.relationFieldId,
      columns: fields.map(({ id, source: fieldSource }) => ({ fieldId: id, source: fieldSource })),
    },
  } as Schema;
}

export default function CanvasEditorPage() {
  const hostRef = useRef<HTMLDivElement>(null);
  const designerRef = useRef<DesignerHandle | null>(null);
  const schemaDefaultsRef = useRef<Record<string, Schema>>({});
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const [language, setLanguage] = useState<'fa' | 'en'>('fa');
  const [chrome, setChrome] = useState<EditorChrome | null>(null);
  const [editorLabels, setEditorLabels] = useState<PrintEditorLabels | null>(null);
  const [catalog, setCatalog] = useState<PrintSourceCatalog>({ fields: [], subtables: [], loading: false });
  const [selectedSchema, setSelectedSchema] = useState<DesignerSelectedSchema | null>(null);
  const [selection, setSelection] = useState<DesignerSelectedSchema[]>([]);
  const [pageSize, setPageSize] = useState<{ width: number; height: number } | null>(null);
  const [templateState, setTemplateState] = useState<Template | null>(null);
  const [subtableSelections, setSubtableSelections] = useState<Record<string, string[]>>({});
  const [pageInfo, setPageInfo] = useState({ currentPage: 0, totalPages: 1 });
  const [imageFile, setImageFile] = useState<File | File[] | null>(null);
  const [assetFile, setAssetFile] = useState<File | File[] | null>(null);
  const [assetKey, setAssetKey] = useState<string | null>(null);
  const [assets, setAssets] = useState<PrintAsset[]>([]);
  const assetsRef = useRef<PrintAsset[]>([]);
  const [assetError, setAssetError] = useState(false);

  assetsRef.current = assets;
  const [hostState, setHostState] = useState<HostState>({
    name: '',
    designerStatus: 'loading',
    isSaving: false,
    error: '',
    designerError: '',
  });

  useEffect(() => {
    let disposed = false;
    let generation = 0;

    const handleMessage = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin || event.source !== window.parent || !isRecord(event.data)) return;

      if (event.data.type === 'astryx-print-get-template') {
        const requestId = event.data.requestId;
        const template = designerRef.current?.getTemplate();

        if (typeof requestId === 'string' && template) {
          sendToHost({ type: 'astryx-print-current-template', requestId, template });
        }

        return;
      }

      if (event.data.type === 'astryx-print-host-state') {
        if (isRecord(event.data) && isHostState(event.data.hostState)) setHostState(event.data.hostState);
        return;
      }

      if (event.data.type === 'astryx-print-catalog') {
        const nextCatalog = isRecord(event.data) ? event.data.catalog : undefined;

        if (isPrintSourceCatalog(nextCatalog)) {
          setCatalog(nextCatalog);
          setSubtableSelections((current) => Object.fromEntries(nextCatalog.subtables.map((source) => [
            source.relationFieldId,
            current[source.relationFieldId] ?? source.fields.map((field) => field.id),
          ])));
        }

        return;
      }

      if (event.data.type !== 'astryx-print-init') return;

      const message = event.data as unknown as InitMessage;

      if (
        !message.template ||
        !isRecord(message.template) ||
        !isRecord(message.theme) ||
        (message.language !== 'fa' && message.language !== 'en') ||
        !isDesignerLabels(message.labels) ||
        !isPrintEditorLabels(message.editorLabels) ||
        !isPrintSourceCatalog(message.catalog) ||
        !isEditorChrome(message.chrome) ||
        !isHostState(message.hostState)
      ) {
        sendToHost({ type: 'astryx-print-error' });
        return;
      }

      setChrome(message.chrome);
      setAssetKey(typeof message.assetStorageKey === 'string' ? message.assetStorageKey : null);
      try { setAssets(typeof message.assetStorageKey === 'string' ? readPrintAssets(window.localStorage, message.assetStorageKey) : []); } catch { setAssets([]); }

      setAssetError(false);
      setTemplateState(message.template);
      setEditorLabels(message.editorLabels);
      setCatalog(message.catalog);
      setSelectedSchema(null);
      setSelection([]);
      setPageSize(typeof message.template.basePdf === 'object' && 'width' in message.template.basePdf
        ? { width: message.template.basePdf.width, height: message.template.basePdf.height } : null);
      setSubtableSelections(Object.fromEntries(message.catalog.subtables.map((source) => [
        source.relationFieldId,
        source.fields.map((field) => field.id),
      ])));
      setHostState(message.hostState);
      setMode(message.mode === 'dark' ? 'dark' : 'light');
      setLanguage(message.language);
      const currentGeneration = ++generation;

      designerRef.current?.destroy();
      designerRef.current = null;

      void (async () => {
        try {
          const [ui, schemas, ...fontResponses] = await Promise.all([
            import('@pdfme/ui'),
            import('@pdfme/schemas'),
            fetch('/fonts/peyda/Peyda-Regular.ttf', { credentials: 'same-origin' }),
            fetch('/fonts/peyda/Peyda-Medium.ttf', { credentials: 'same-origin' }),
            fetch('/fonts/peyda/Peyda-SemiBold.ttf', { credentials: 'same-origin' }),
            fetch('/fonts/peyda/Peyda-Bold.ttf', { credentials: 'same-origin' }),
          ]);

          if (fontResponses.some((response) => !response.ok)) throw new Error('font load failed');
          const [fontData, medium, semibold, bold] = await Promise.all(fontResponses.map((response) => response.arrayBuffer()));

          if (disposed || currentGeneration !== generation || !hostRef.current) return;

          const plugins = {
            text: schemas.text,
            table: schemas.table,
            image: schemas.image,
            qrcode: schemas.barcodes.qrcode,
            code128: schemas.barcodes.code128,
            line: schemas.line,
            rectangle: schemas.rectangle,
            ellipse: schemas.ellipse,
          };

          schemaDefaultsRef.current = Object.fromEntries(Object.entries(plugins).flatMap(([type, plugin]) => {
            const schema = plugin?.propPanel?.defaultSchema;

            return schema ? [[type, schema as Schema]] : [];
          }));
          const designer = new ui.Designer({
            domContainer: hostRef.current,
            template: message.template,
            plugins,
            options: createPrintDesignerOptions(fontData, message.theme, message.language, message.labels, { medium, semibold, bold }),
          });

          if (disposed || currentGeneration !== generation) {
            designer.destroy();
            return;
          }

          designerRef.current = designer;
          designer.onChangeTemplate(setTemplateState);
          designer.onChangeSelection((selection) => {
            setSelection(selection.schemas);
            setSelectedSchema(selection.schemas.at(-1) ?? null);
          });
          designer.onPageChange(setPageInfo);
          setPageInfo({ currentPage: designer.getPageCursor(), totalPages: designer.getTotalPages() });
          setHostState((current) => ({ ...current, designerStatus: 'ready' }));
          sendToHost({ type: 'astryx-print-loaded' });
        } catch {
          if (!disposed && currentGeneration === generation) {
            setHostState((current) => ({ ...current, designerStatus: 'error' }));
            sendToHost({ type: 'astryx-print-error' });
          }
        }
      })();
    };

    window.addEventListener('message', handleMessage);
    sendToHost({ type: 'astryx-print-ready' });

    return () => {
      disposed = true;
      generation += 1;
      window.removeEventListener('message', handleMessage);
      designerRef.current?.destroy();
      designerRef.current = null;
    };
  }, []);

  const sendName = (name: string) => {
    setHostState((current) => ({ ...current, name }));
    sendToHost({ type: 'astryx-print-name-change', name });
  };

  const selectAfterRender = (designer: DesignerHandle, pageIndex: number, name: string) => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (designerRef.current === designer) {
        designer.selectSchemas({ pageIndex, name }, { pageIndex });
      }
    }));
  };

  const addCanvasSchema = (schema: Schema, labelSchema?: Schema) => {
    const designer = designerRef.current;

    if (!designer) return;

    const template = designer.getTemplate();
    const pageIndex = designer.getPageCursor();
    const schemas = template.schemas.map((page) => [...page]);
    const currentPage = schemas[pageIndex] ?? [];
    const maxY = currentPage.reduce((maximum, item) => Math.max(maximum, item.position.y + item.height + 5), 18);
    const pageWidth = pageSize?.width ?? 210;
    const pageHeight = pageSize?.height ?? 297;
    const itemHeight = Math.min(Math.max(1, schema.height || 12), pageHeight - 28);
    let targetPage = pageIndex;

    if (maxY + itemHeight > pageHeight - 12) {
      if (schemas.length >= 32) return;
      targetPage = pageIndex + 1;
      schemas.splice(targetPage, 0, []);
    }

    const targetSchemas = schemas[targetPage] ?? [];
    const added = {
      ...schema,
      name: schema.name || randomSchemaName(schema.type),
      width: Math.min(schema.width, Math.max(1, pageWidth - 28)),
      height: itemHeight,
      position: { x: 14, y: targetPage === pageIndex ? maxY : 14 },
    };

    if (labelSchema) {
      const labelWidth = Math.min(labelSchema.width, (pageWidth - 28) / 3);

      targetSchemas.push({ ...labelSchema, width: labelWidth, position: { x: pageWidth - 14 - labelWidth, y: added.position.y } });
      added.width = Math.max(1, pageWidth - 32 - labelWidth);
      added.position = { x: 14, y: added.position.y };
    }

    targetSchemas.push(added);
    schemas[targetPage] = targetSchemas;
    designer.updateTemplate({ ...template, schemas }, { page: targetPage });
    selectAfterRender(designer, targetPage, added.name);
  };

  const addFieldSource = (source: PrintFieldSource) => {
    const schema = schemaDefaultsRef.current.text;

    if (!schema) return;

    const boundSchema = {
      ...schema,
      name: randomSchemaName('af_field'),
      content: source.name,
      position: { ...schema.position },
      width: 84,
      height: 12,
      fontName: 'Peyda',
      fontSize: 12,
      alignment: 'right',
      verticalAlignment: 'middle',
      ...(source.kind === 'field' && source.fieldId ? { appflowyFieldId: source.fieldId } : {}),
      ...(source.kind === 'field-description' && source.fieldId ? { appflowyDescriptionFieldId: source.fieldId } : {}),
      ...(source.kind === 'database-description' ? { appflowyDatabaseDescription: true } : {}),
      ...(source.kind === 'related-description' && source.relationFieldId && source.fieldId
        ? { appflowyRelatedDescription: { relationFieldId: source.relationFieldId, fieldId: source.fieldId } }
        : {}),
    } as Schema;

    const labelSchema = {
      ...schema,
      name: randomSchemaName('af_label'),
      content: `${source.name}:`,
      width: 46,
      height: 12,
      fontName: 'Peyda',
      fontSize: 11,
      alignment: 'right',
      verticalAlignment: 'middle',
      position: { x: 150, y: 0 },
    } as Schema;

    addCanvasSchema({ ...boundSchema, width: 130 }, labelSchema);
  };

  const addSubtable = (source: PrintSubtableSource) => {
    const selected = subtableSelections[source.relationFieldId] ?? [];
    const fields = source.fields.filter((field) => selected.includes(field.id));

    if (fields.length > 0) addCanvasSchema(tableSchemaForSubtable(source, fields));
  };

  const addVisualComponent = (type: string) => {
    const schema = schemaDefaultsRef.current[type];

    if (schema) addCanvasSchema({ ...schema, name: randomSchemaName(`af_${type}`), position: { ...schema.position } });
  };

  const updateSelectedSchema = (patch: Partial<Schema>) => {
    const designer = designerRef.current;
    const selected = designer?.getSelection().schemas.at(-1);

    if (!designer || !selected) return;

    const template = designer.getTemplate();
    const page = template.schemas[selected.pageIndex];

    if (!page?.[selected.schemaIndex]) return;
    page[selected.schemaIndex] = { ...page[selected.schemaIndex], ...patch };
    designer.updateTemplate(template, { page: selected.pageIndex });
    selectAfterRender(designer, selected.pageIndex, selected.name);
  };

  const removeSelectedSchema = () => {
    const designer = designerRef.current;
    const selected = designer?.getSelection().schemas.at(-1);

    if (!designer || !selected) return;

    const template = designer.getTemplate();

    template.schemas[selected.pageIndex] = template.schemas[selected.pageIndex]
      .filter((_schema, index) => index !== selected.schemaIndex);
    designer.updateTemplate(template, { page: selected.pageIndex });
    setSelectedSchema(null);
  };

  const duplicateSelectedSchema = () => {
    const selected = designerRef.current?.getSelection().schemas.at(-1);

    if (!selected) return;
    addCanvasSchema({ ...selected.schema, name: randomSchemaName('af_copy'), position: { ...selected.schema.position } });
  };

  const uploadImage = (files: File | File[] | null) => {
    setImageFile(files);
    const file = Array.isArray(files) ? files[0] : files;
    const selectedName = designerRef.current?.getSelection().schemas.at(-1)?.name;

    if (!file || !selectedName || !['image/png', 'image/jpeg'].includes(file.type) || file.size > 1_000_000) return;
    const reader = new FileReader();

    reader.onload = () => {
      if (designerRef.current?.getSelection().schemas.at(-1)?.name === selectedName && typeof reader.result === 'string') {
        updateSelectedSchema({ content: reader.result });
      }
    };

    reader.readAsDataURL(file);
  };

  const saveAsset = (files: File | File[] | null) => {
    setAssetFile(files);
    const file = Array.isArray(files) ? files[0] : files;

    if (!file) return;
    if (!assetKey || assets.length >= PRINT_ASSET_LIMIT || file.size > PRINT_ASSET_FILE_LIMIT || !['image/png', 'image/jpeg'].includes(file.type)) {
      setAssetError(true);
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result !== 'string') { setAssetError(true); return; }

      const next = [...assetsRef.current, { id: randomSchemaName('asset'), name: file.name.slice(0, 120), data: reader.result }];

      try {
        if (!writePrintAssets(window.localStorage, assetKey, next)) { setAssetError(true); return; }

        assetsRef.current = next;

        setAssets(next);
        setAssetError(false);
        setAssetFile(null);
      } catch { setAssetError(true); }
    };

    reader.onerror = () => setAssetError(true);
    reader.readAsDataURL(file);
  };

  const removeAsset = (id: string) => {
    if (!assetKey) return;
    const next = assets.filter((asset) => asset.id !== id);

    try {
      if (!writePrintAssets(window.localStorage, assetKey, next)) { setAssetError(true); return; }

      assetsRef.current = next;

      setAssets(next);
      setAssetError(false);
    } catch { setAssetError(true); }
  };

  const changePage = (delta: number) => {
    const designer = designerRef.current;

    if (!designer) return;
    const page = Math.max(0, Math.min(designer.getTotalPages() - 1, designer.getPageCursor() + delta));

    if (page !== designer.getPageCursor()) designer.updateTemplate(designer.getTemplate(), { page });
  };

  const addPage = () => {
    const designer = designerRef.current;

    if (!designer) return;
    const template = designer.getTemplate();
    const page = designer.getPageCursor() + 1;

    template.schemas.splice(page, 0, []);
    designer.updateTemplate(template, { page });
  };

  const removePage = () => {
    const designer = designerRef.current;

    if (!designer || designer.getTotalPages() < 2 || designer.getPageCursor() === 0 || !editorLabels ||
      !window.confirm(editorLabels.removePageConfirm)) return;
    const template = designer.getTemplate();
    const page = designer.getPageCursor();

    template.schemas.splice(page, 1);
    designer.updateTemplate(template, { page: page - 1 });
  };

  const applyPositions = (kind: AlignAction | 'anchor', horizontal?: 'left' | 'center' | 'right', vertical?: 'top' | 'middle' | 'bottom') => {
    const designer = designerRef.current;
    const selected = designer?.getSelection().schemas ?? [];

    if (!designer || !pageSize || !selected.length || selected.some((item) => item.schema.rotate)) return;
    const boxes = selected.map(({ schema }) => ({ ...schema.position, width: schema.width, height: schema.height }));
    const next = kind === 'anchor' && horizontal && vertical
      ? anchorBoxes(boxes, pageSize, horizontal, vertical)
      : alignBoxes(boxes, pageSize, kind as AlignAction);
    const template = designer.getTemplate();
    const page = selected[0].pageIndex;

    selected.forEach((item, index) => {
      const schema = template.schemas[page]?.[item.schemaIndex];

      if (schema) schema.position = { x: Math.round(next[index].x * 100) / 100, y: Math.round(next[index].y * 100) / 100 };
    });
    designer.updateTemplate(template, { page });
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (designerRef.current === designer) designer.selectSchemas(selected.map((item) => ({ name: item.name, pageIndex: page })), { pageIndex: page });
    }));
  };

  const changePageSize = (width: number, height: number) => {
    const designer = designerRef.current;
    const template = designer?.getTemplate();

    if (!designer || !template || typeof template.basePdf !== 'object' || !('width' in template.basePdf) || !editorLabels) return;
    const boxes = template.schemas.flat().map((schema) => ({ ...schema.position, width: schema.width, height: schema.height }));

    const padding = template.basePdf.padding;
    const rotated = template.schemas.flat().some((schema) => Boolean(schema.rotate));

    if (!canFitPage(boxes, width, height) || width <= padding[1] + padding[3] || height <= padding[0] + padding[2] ||
      (rotated && (width < template.basePdf.width || height < template.basePdf.height))) {
      window.alert(editorLabels.pageSizeInvalid);
      return;
    }

    const page = designer.getPageCursor();

    designer.updateTemplate({ ...template, basePdf: { ...template.basePdf, width, height } }, { page });
    setPageSize({ width, height });
  };

  const moveLayer = (schemaName: string, delta: number) => {
    const designer = designerRef.current;
    const template = designer?.getTemplate();
    const pageIndex = designer?.getPageCursor() ?? 0;
    const page = template?.schemas[pageIndex];
    const from = page?.findIndex((schema) => schema.name === schemaName) ?? -1;
    const to = from + delta;

    if (!designer || !template || !page || from < 0 || to < 0 || to >= page.length) return;
    template.schemas[pageIndex] = reorderLayers(page, schemaName, delta);
    designer.updateTemplate(template, { page: pageIndex });
    selectAfterRender(designer, pageIndex, schemaName);
  };

  const renderFieldSource = (source: PrintFieldSource) => (
    <Button
      key={source.id}
      label={source.name}
      onClick={() => addFieldSource(source)}
      size='sm'
      variant='secondary'
    />
  );
  const pageNumber = new Intl.NumberFormat(language === 'fa' ? 'fa-IR' : 'en-US', { useGrouping: false });

  return (
    <Theme theme={FigmaLTheme} mode={mode}>
      <main className='canvas-editor-app' dir={language === 'fa' ? 'rtl' : 'ltr'} lang={language}>
        {chrome ? (
          <Layout
            height='fill'
            padding={0}
            header={(
              <LayoutHeader hasDivider padding={3}>
                <VStack gap={0}>
                  <HStack align='center' gap={3} justify='between' width='100%' wrap='wrap'>
                    <HStack align='center' gap={2}>
                      <Heading level={2}>{chrome.title}</Heading>
                      <InfoTip content={chrome.designerLanguageNotice} label={chrome.designerLanguageNotice} />
                    </HStack>
                    <TextInput
                      isLabelHidden
                      label={chrome.templateName}
                      onChange={(name) => sendName(name.slice(0, 120))}
                      placeholder={chrome.templateName}
                      value={hostState.name}
                      width='min(24rem, 100%)'
                    />
                    <ButtonGroup label={chrome.title} size='md'>
                      <Button
                        icon={<X size={16} />}
                        label={chrome.cancel}
                        onClick={() => sendToHost({ type: 'astryx-print-cancel' })}
                        variant='secondary'
                      />
                      <Button
                        icon={<Save size={16} />}
                        isDisabled={hostState.designerStatus !== 'ready' || hostState.isSaving}
                        isLoading={hostState.isSaving}
                        label={chrome.saveTemplate}
                        onClick={() => sendToHost({ type: 'astryx-print-save' })}
                        variant='primary'
                      />
                    </ButtonGroup>
                  </HStack>
                  <Banner
                    collapsible={false}
                    container='section'
                    status='info'
                    title={chrome.fieldBindingNotice}
                  />
                </VStack>
              </LayoutHeader>
            )}
            content={(
              <LayoutContent label={chrome.title} padding={0}>
                <HStack className='canvas-editor-content' height='100%' gap={3} width='100%'>
                  <Card className='print-editor-source-panel' height='100%' padding={3} variant='muted'>
                    <VStack align='stretch' gap={3} height='100%'>
                      <Heading level={3}>{editorLabels?.components}</Heading>
                      <div className='print-editor-component-tools'>
                        {[
                          { type: 'text', label: editorLabels?.addText, icon: Type },
                          { type: 'table', label: editorLabels?.addTable, icon: Table2 },
                          { type: 'image', label: editorLabels?.addImage, icon: Image },
                          { type: 'qrcode', label: editorLabels?.addQrCode, icon: QrCode },
                          { type: 'code128', label: editorLabels?.addBarcode, icon: Barcode },
                          { type: 'line', label: editorLabels?.addLine, icon: Minus },
                          { type: 'rectangle', label: editorLabels?.addRectangle, icon: Square },
                          { type: 'ellipse', label: editorLabels?.addEllipse, icon: Circle },
                        ].map(({ type, label, icon: ToolIcon }) => (
                          <Button key={type} icon={<ToolIcon size={16} />} label={label || ''} onClick={() => addVisualComponent(type)} size='sm' variant='secondary' />
                        ))}
                      </div>
                      <div className='print-editor-source-scroll'>
                        <Card padding={3} variant='transparent'>
                          <VStack align='stretch' gap={2}>
                            <Heading level={4}>{editorLabels?.assets}</Heading>
                            <Text size='sm' color='secondary'>{editorLabels?.assetsHelp}</Text>
                            <FileInput label={editorLabels?.addAsset || ''} accept='image/png,image/jpeg' maxSize={PRINT_ASSET_FILE_LIMIT} value={assetFile} onChange={saveAsset} isDisabled={!assetKey || assets.length >= PRINT_ASSET_LIMIT} />
                            {assetError ? <Banner status='error' container='section' collapsible={false} title={editorLabels?.assetError || ''} /> : null}
                            {assets.map((asset) => (
                              <HStack key={asset.id} align='center' gap={2}>
                                <img className='print-editor-asset-thumb' src={asset.data} alt='' />
                                <Button label={asset.name} size='sm' variant='secondary' onClick={() => {
                                  const schema = schemaDefaultsRef.current.image;

                                  if (schema) addCanvasSchema({ ...schema, name: randomSchemaName('af_image'), content: asset.data, position: { ...schema.position } });
                                }} />
                                <Button isIconOnly size='sm' variant='secondary' icon={<Trash2 size={16} />} label={`${editorLabels?.removeAsset || ''}: ${asset.name}`} onClick={() => removeAsset(asset.id)} />
                              </HStack>
                            ))}
                          </VStack>
                        </Card>
                        <Card padding={3} variant='transparent'>
                          <VStack align='stretch' gap={2}>
                            <Heading level={4}>{editorLabels?.layers}</Heading>
                            {(templateState?.schemas[pageInfo.currentPage]?.length ?? 0) === 0 ? <Text size='sm'>{editorLabels?.noLayers}</Text> : (
                              <TreeList density='compact' variant='lineGuides' aria-label={editorLabels?.layers} items={[{
                                id: `page-${pageInfo.currentPage}`,
                                label: `${editorLabels?.layerPage || ''} ${pageNumber.format(pageInfo.currentPage + 1)}`,
                                isExpanded: true,
                                startContent: <Layers size={16} aria-hidden />,
                                children: (templateState?.schemas[pageInfo.currentPage] ?? []).map((schema, index, page) => ({
                                id: schema.name,
                                label: typeof schema.appflowyLayerLabel === 'string' && schema.appflowyLayerLabel.trim() ? schema.appflowyLayerLabel : schema.type === 'text' && schema.content ? schema.content.slice(0, 40) : ({ image: editorLabels?.addImage, table: editorLabels?.addTable, qrcode: editorLabels?.addQrCode, code128: editorLabels?.addBarcode, rectangle: editorLabels?.addRectangle, ellipse: editorLabels?.addEllipse, line: editorLabels?.addLine } as Record<string, string | undefined>)[schema.type] || editorLabels?.addText,
                                startContent: (() => {
                                  const Icon = ({ text: Type, image: Image, table: Table2, qrcode: QrCode, code128: Barcode, rectangle: Square, ellipse: Circle, line: Minus } as Record<string, typeof Type>)[schema.type] || Layers;

                                  return <Icon size={16} aria-hidden />;
                                })(),
                                isSelected: selection.some((item) => item.name === schema.name),
                                onClick: (event: MouseEvent) => {
                                  const names = toggleLayerSelection(selection.map((item) => item.name), schema.name, event.shiftKey);

                                  designerRef.current?.selectSchemas(names.map((name) => ({ pageIndex: pageInfo.currentPage, name })), { pageIndex: pageInfo.currentPage });
                                },
                                endContent: <HStack gap={0}>
                                  <Button isIconOnly size='sm' icon={<ArrowUp size={14} />} label={editorLabels?.layerForward || ''} isDisabled={index === page.length - 1} onClick={(event) => { event.stopPropagation(); moveLayer(schema.name, 1); }} />
                                  <Button isIconOnly size='sm' icon={<ArrowDown size={14} />} label={editorLabels?.layerBackward || ''} isDisabled={index === 0} onClick={(event) => { event.stopPropagation(); moveLayer(schema.name, -1); }} />
                                </HStack>,
                              })).reverse(),
                              }]} />
                            )}
                          </VStack>
                        </Card>
                        <Card padding={3} variant='transparent'>
                          <VStack align='stretch' gap={2}>
                            <Heading level={4}>{editorLabels?.rowFields}</Heading>
                            {catalog.fields.filter((field) => field.kind === 'field').length > 0
                              ? catalog.fields.filter((field) => field.kind === 'field').map(renderFieldSource)
                              : <Text size='sm'>{editorLabels?.noFields}</Text>}
                          </VStack>
                        </Card>
                        {catalog.fields.some((field) => field.kind !== 'field') ? (
                          <Card padding={3} variant='transparent'>
                            <VStack align='stretch' gap={2}>
                              <Heading level={4}>{editorLabels?.descriptions}</Heading>
                              {catalog.fields.filter((field) => field.kind !== 'field').map(renderFieldSource)}
                            </VStack>
                          </Card>
                        ) : null}
                        {catalog.subtables.length > 0 ? (
                          <Card padding={3} variant='transparent'>
                            <VStack align='stretch' gap={3}>
                              <Heading level={4}>{editorLabels?.relatedTables}</Heading>
                              {catalog.subtables.map((source) => (
                                <Card key={source.relationFieldId} padding={3} variant='muted'>
                                  <VStack align='stretch' gap={2}>
                                    <Text weight='semibold'>{source.name}</Text>
                                    <Text color='secondary' size='sm'>{source.targetName}</Text>
                                    {source.fields.length > 0 ? source.fields.map((field) => {
                                      const selected = subtableSelections[source.relationFieldId] ?? [];
                                      const isSelected = selected.includes(field.id);

                                      return (
                                        <Button
                                          key={`${source.relationFieldId}:${field.source}:${field.id}`}
                                          label={`${isSelected ? '✓ ' : ''}${field.name}`}
                                          onClick={() => setSubtableSelections((current) => {
                                            const previous = current[source.relationFieldId] ?? [];
                                            const next = isSelected
                                              ? previous.filter((id) => id !== field.id)
                                              : [...new Set([...previous, field.id])];

                                            return { ...current, [source.relationFieldId]: next };
                                          })}
                                          size='sm'
                                          variant={isSelected ? 'primary' : 'secondary'}
                                        />
                                      );
                                    }) : <Text size='sm'>{editorLabels?.noSubtableFields}</Text>}
                                    <Button
                                      isDisabled={!(subtableSelections[source.relationFieldId] ?? []).length}
                                      label={editorLabels?.addSubtable || ''}
                                      onClick={() => addSubtable(source)}
                                      size='sm'
                                      variant='primary'
                                    />
                                  </VStack>
                                </Card>
                              ))}
                            </VStack>
                          </Card>
                        ) : null}
                        {catalog.loading ? (
                          <Banner collapsible={false} container='section' status='info' title={editorLabels?.relatedFieldHelp || ''} />
                        ) : null}
                        {catalog.warning ? (
                          <Banner collapsible={false} container='section' status='warning' title={catalog.warning} />
                        ) : null}
                      </div>
                    </VStack>
                  </Card>
                  <VStack className='print-editor-workspace' gap={0} height='100%'>
                  {hostState.error || hostState.designerError ? (
                    <Banner
                      collapsible={false}
                      container='section'
                      role='alert'
                      status='error'
                      title={hostState.error || hostState.designerError}
                    />
                  ) : null}
                  {hostState.designerStatus === 'loading' ? (
                    <Banner collapsible={false} container='section' status='info' title={chrome.loadingDesigner} />
                  ) : null}
                  <Card
                    className='pdfme-designer-host'
                    padding={0}
                    ref={hostRef}
                    variant='transparent'
                  />
                  {editorLabels ? (
                    <Card className='print-editor-canvas-toolbar' padding={2} variant='muted'>
                      <HStack align='center' gap={2} justify='center' width='100%' wrap='wrap'>
                        <Button
                          isDisabled={pageInfo.currentPage <= 0}
                          label={editorLabels.previousPage}
                          onClick={() => changePage(-1)}
                          size='sm'
                          variant='secondary'
                        />
                        <Text size='sm'>{`${pageNumber.format(pageInfo.currentPage + 1)} / ${pageNumber.format(pageInfo.totalPages)}`}</Text>
                        <Button
                          isDisabled={pageInfo.currentPage + 1 >= pageInfo.totalPages}
                          label={editorLabels.nextPage}
                          onClick={() => changePage(1)}
                          size='sm'
                          variant='secondary'
                        />
                        <Button
                          icon={<ZoomOut size={16} />}
                          label={editorLabels.zoomOut}
                          onClick={() => triggerPdfmeControl(hostRef.current, '.pdfme-ui-zoom-out')}
                          size='sm'
                          variant='secondary'
                        />
                        <Button
                          icon={<ZoomIn size={16} />}
                          label={editorLabels.zoomIn}
                          onClick={() => triggerPdfmeControl(hostRef.current, '.pdfme-ui-zoom-in')}
                          size='sm'
                          variant='secondary'
                        />
                        <Button
                          icon={<MoveHorizontal size={16} />}
                          label={editorLabels.fitPage}
                          onClick={() => triggerPdfmeControl(hostRef.current, '.pdfme-ui-fit-height')}
                          size='sm'
                          variant='secondary'
                        />
                        <Button
                          icon={<FilePlus2 size={16} />}
                          isDisabled={pageInfo.totalPages >= 32}
                          label={editorLabels.addPage}
                          onClick={addPage}
                          size='sm'
                          variant='primary'
                        />
                        <Button
                          icon={<Trash2 size={16} />}
                          isDisabled={pageInfo.totalPages <= 1 || pageInfo.currentPage === 0}
                          label={editorLabels.removePage}
                          onClick={removePage}
                          size='sm'
                          variant='destructive'
                        />
                      </HStack>
                    </Card>
                  ) : null}
                  </VStack>
                  {editorLabels ? (
                    <Card className='print-editor-properties-panel' height='100%' padding={3} variant='muted'>
                      <VStack align='stretch' gap={3}>
                        <Heading level={3}>{editorLabels.pageSettings}</Heading>
                        {pageSize ? <>
                          <Selector label={editorLabels.pagePreset} value='custom' onChange={(value) => {
                            const presets: Record<string, [number, number]> = { a4: [210, 297], a3: [297, 420], a5: [148, 210], letter: [215.9, 279.4] };
                            const preset = presets[value];

                            if (preset) changePageSize(preset[0], preset[1]);
                          }} options={[
                            { value: 'custom', label: editorLabels.pageCustom }, { value: 'a4', label: 'A4' },
                            { value: 'a3', label: 'A3' }, { value: 'a5', label: 'A5' }, { value: 'letter', label: 'Letter' },
                          ]} />
                          <HStack gap={2}>
                            <Button label={editorLabels.portrait} size='sm' variant='secondary' onClick={() => changePageSize(Math.min(pageSize.width, pageSize.height), Math.max(pageSize.width, pageSize.height))} />
                            <Button label={editorLabels.landscape} size='sm' variant='secondary' onClick={() => changePageSize(Math.max(pageSize.width, pageSize.height), Math.min(pageSize.width, pageSize.height))} />
                          </HStack>
                          <NumberInput label={editorLabels.pageWidth} min={40} max={2000} value={pageSize.width} onChange={(value) => changePageSize(value, pageSize.height)} />
                          <NumberInput label={editorLabels.pageHeight} min={40} max={2000} value={pageSize.height} onChange={(value) => changePageSize(pageSize.width, value)} />
                        </> : <Text size='sm'>{editorLabels.pageSizeUnavailable}</Text>}
                        <Heading level={3}>{editorLabels.arrange}</Heading>
                        <Text size='sm' color='secondary'>{editorLabels.arrangeHelp}</Text>
                        <div className='print-editor-arrange-tools'>
                          {([
                            ['left', editorLabels.alignLeft, AlignStartVertical], ['center', editorLabels.alignCenter, AlignCenterVertical], ['right', editorLabels.alignRight, AlignEndVertical],
                            ['top', editorLabels.alignTop, AlignStartHorizontal], ['middle', editorLabels.alignMiddle, AlignCenterHorizontal], ['bottom', editorLabels.alignBottom, AlignEndHorizontal],
                            ['distributeX', editorLabels.distributeHorizontal, Space], ['distributeY', editorLabels.distributeVertical, Space],
                          ] as const).map(([action, label, Icon]) => (
                            <Button key={action} icon={<Icon size={16} style={action === 'distributeY' ? { transform: 'rotate(90deg)' } : undefined} />} label={label} tooltip={label} isIconOnly size='sm' variant='secondary'
                              isDisabled={!pageSize || selection.length < (action.startsWith('distribute') ? 3 : 1) || selection.some((item) => Boolean(item.schema.rotate))}
                              onClick={() => applyPositions(action)} />
                          ))}
                        </div>
                        <Text size='sm'>{editorLabels.anchor}</Text>
                        <div className='print-editor-anchor-grid'>
                          {(['top', 'middle', 'bottom'] as const).flatMap((vertical) => (['left', 'center', 'right'] as const).map((horizontal) => {
                            const label = `${editorLabels.anchor}: ${{ left: editorLabels.alignLeft, center: editorLabels.alignCenter, right: editorLabels.alignRight }[horizontal]} · ${{ top: editorLabels.alignTop, middle: editorLabels.alignMiddle, bottom: editorLabels.alignBottom }[vertical]}`;

                            return <Button key={`${vertical}-${horizontal}`} label={label} tooltip={label} size='sm' variant='secondary'
                              isDisabled={!pageSize || !selection.length || selection.some((item) => Boolean(item.schema.rotate))}
                              onClick={() => applyPositions('anchor', horizontal, vertical)}>•</Button>;
                          }))}
                        </div>
                        {selection.some((item) => Boolean(item.schema.rotate)) ? <Text size='sm'>{editorLabels.rotatedArrangeUnavailable}</Text> : null}
                        <Heading level={3}>{editorLabels.properties}</Heading>
                        {!selectedSchema ? <Text color='secondary' size='sm'>{editorLabels.selectElement}</Text> : <>
                        <Text size='sm'>{({ text: editorLabels.addText, image: editorLabels.addImage, qrcode: editorLabels.addQrCode, code128: editorLabels.addBarcode, line: editorLabels.addLine, rectangle: editorLabels.addRectangle, ellipse: editorLabels.addEllipse, table: editorLabels.addTable } as Record<string, string>)[selectedSchema.schema.type] || editorLabels.properties}</Text>
                        <LayerNameInput key={selectedSchema.name} label={editorLabels.layerName} value={typeof selectedSchema.schema.appflowyLayerLabel === 'string' ? selectedSchema.schema.appflowyLayerLabel : ''} placeholder={editorLabels.layerNamePlaceholder} onCommit={(appflowyLayerLabel) => updateSelectedSchema({ appflowyLayerLabel })} />
                        <NumberInput
                          label={editorLabels.xPosition}
                          onChange={(value) => updateSelectedSchema({ position: { ...selectedSchema.schema.position, x: value } })}
                          value={selectedSchema.schema.position.x}
                        />
                        <NumberInput
                          label={editorLabels.yPosition}
                          onChange={(value) => updateSelectedSchema({ position: { ...selectedSchema.schema.position, y: value } })}
                          value={selectedSchema.schema.position.y}
                        />
                        <NumberInput
                          label={editorLabels.width}
                          onChange={(value) => updateSelectedSchema({ width: value })}
                          value={selectedSchema.schema.width}
                        />
                        <NumberInput
                          label={editorLabels.height}
                          onChange={(value) => updateSelectedSchema({ height: value })}
                          value={selectedSchema.schema.height}
                        />
                        {selectedSchema.schema.type === 'image' ? (
                          <FileInput accept='image/png,image/jpeg' label={editorLabels.uploadImage} maxSize={1000000} onChange={uploadImage} value={imageFile} />
                        ) : selectedSchema.schema.type !== 'table' && typeof selectedSchema.schema.content === 'string' ? (
                          <>
                            <TextArea
                              label={editorLabels.content}
                              onChange={(content) => updateSelectedSchema({ content })}
                              value={typeof selectedSchema.schema.content === 'string' ? selectedSchema.schema.content : ''}
                            />
                            {selectedSchema.schema.type === 'text' ? (
                              <NumberInput
                                label={editorLabels.fontSize}
                                onChange={(value) => updateSelectedSchema({ fontSize: value })}
                                value={typeof selectedSchema.schema.fontSize === 'number' ? selectedSchema.schema.fontSize : 12}
                              />
                            ) : null}
                          </>
                        ) : null}
                        {selectedSchema.schema.type === 'text' ? (
                          <>
                            <Selector label={editorLabels.font} value={String(selectedSchema.schema.fontName || 'Peyda')} onChange={(fontName) => updateSelectedSchema({ fontName })} options={[
                              { value: 'Peyda', label: editorLabels.fontRegular }, { value: 'Peyda Medium', label: editorLabels.fontMedium },
                              { value: 'Peyda SemiBold', label: editorLabels.fontSemiBold }, { value: 'Peyda Bold', label: editorLabels.fontBold },
                              { value: 'Roboto', label: editorLabels.fontLegacy },
                            ]} />
                            <Selector label={editorLabels.alignment} value={String(selectedSchema.schema.alignment || 'right')} onChange={(alignment) => updateSelectedSchema({ alignment })} options={[
                              { value: 'right', label: editorLabels.alignRight }, { value: 'center', label: editorLabels.alignCenter }, { value: 'left', label: editorLabels.alignLeft },
                            ]} />
                            <Selector label={editorLabels.verticalAlignment} value={String(selectedSchema.schema.verticalAlignment || 'middle')} onChange={(verticalAlignment) => updateSelectedSchema({ verticalAlignment })} options={[
                              { value: 'top', label: editorLabels.alignTop }, { value: 'middle', label: editorLabels.alignMiddle }, { value: 'bottom', label: editorLabels.alignBottom },
                            ]} />
                            <ColorInput label={editorLabels.textColor} value={String(selectedSchema.schema.fontColor || '#111111')} onChange={(fontColor) => updateSelectedSchema({ fontColor })} />
                            <Switch label={editorLabels.underline} value={selectedSchema.schema.underline === true} onChange={(underline) => updateSelectedSchema({ underline })} />
                          </>
                        ) : null}
                        {selectedSchema.schema.type === 'table' ? (
                          <>
                            <TableTextInput
                              key={`${selectedSchema.name}:head`}
                              label={editorLabels.tableHeaders}
                              description={selectedSchema.schema.appflowySubtableBinding ? editorLabels.boundHeadersHelp : editorLabels.tableHeadersHelp}
                              value={Array.isArray(selectedSchema.schema.head) ? selectedSchema.schema.head.join(' | ') : ''}
                              onCommit={(value) => {
                                const oldHead = Array.isArray(selectedSchema.schema.head) ? selectedSchema.schema.head : [];
                                const head = value.split('|').map((item) => item.trim());

                                if (selectedSchema.schema.appflowySubtableBinding && head.length !== oldHead.length) return false;
                                updateSelectedSchema({
                                  head,
                                  headWidthPercentages: head.map(() => 100 / head.length),
                                  ...(!selectedSchema.schema.appflowySubtableBinding
                                    ? { content: JSON.stringify(normalizeTableRows(parseTableRows(selectedSchema.schema.content), head.length)) }
                                    : {}),
                                });
                              }}
                            />
                            {!selectedSchema.schema.appflowySubtableBinding ? (
                              <TableTextInput
                                key={`${selectedSchema.name}:rows`}
                                label={editorLabels.tableRows}
                                description={editorLabels.tableRowsHelp}
                                value={parseTableRows(selectedSchema.schema.content).map((row) => row.join(' | ')).join('\n')}
                                onCommit={(value) => {
                                  const columns = Array.isArray(selectedSchema.schema.head) ? selectedSchema.schema.head.length : 1;
                                  const rows = value ? value.split('\n').map((row) => row.split('|').map((item) => item.trim())) : [];

                                  updateSelectedSchema({ content: JSON.stringify(normalizeTableRows(rows, columns)) });
                                }}
                              />
                            ) : <Text size='sm' color='secondary'>{editorLabels.boundTableHelp}</Text>}
                            <Switch label={editorLabels.tableRepeatHead} value={selectedSchema.schema.repeatHead === true} onChange={(repeatHead) => updateSelectedSchema({ repeatHead })} />
                            {([
                              ['headStyles', 'fontColor', editorLabels.tableHeadTextColor, '#ffffff'],
                              ['headStyles', 'backgroundColor', editorLabels.tableHeadBackgroundColor, '#2980ba'],
                              ['bodyStyles', 'fontColor', editorLabels.tableBodyTextColor, '#000000'],
                              ['bodyStyles', 'backgroundColor', editorLabels.tableBodyBackgroundColor, '#ffffff'],
                              ['bodyStyles', 'alternateBackgroundColor', editorLabels.tableAlternateColor, '#f5f5f5'],
                              ['headStyles', 'borderColor', editorLabels.tableHeadBorderColor, '#000000'],
                              ['bodyStyles', 'borderColor', editorLabels.tableCellBorderColor, '#888888'],
                              ['tableStyles', 'borderColor', editorLabels.tableBorderColor, '#000000'],
                            ] as const).map(([group, property, label, fallback]) => {
                              const style = isRecord(selectedSchema.schema[group]) ? selectedSchema.schema[group] : {};

                              return <ColorInput key={`${selectedSchema.name}:${group}:${property}`} label={label} value={typeof style[property] === 'string' ? String(style[property]) : fallback} onChange={(value) => updateSelectedSchema({ [group]: { ...style, [property]: value } })} />;
                            })}
                            <NumberInput label={editorLabels.tableBorderWidth} min={0} max={20} step={0.1} value={isRecord(selectedSchema.schema.tableStyles) && typeof selectedSchema.schema.tableStyles.borderWidth === 'number' ? selectedSchema.schema.tableStyles.borderWidth : 0} onChange={(borderWidth) => updateSelectedSchema({ tableStyles: { ...(isRecord(selectedSchema.schema.tableStyles) ? selectedSchema.schema.tableStyles : {}), borderWidth } })} />
                            {(['headStyles', 'bodyStyles'] as const).map((group) => {
                              const style = isRecord(selectedSchema.schema[group]) ? selectedSchema.schema[group] : {};
                              const width = isRecord(style.borderWidth) && typeof style.borderWidth.top === 'number' ? style.borderWidth.top : 0;

                              return <NumberInput key={group} label={group === 'headStyles' ? editorLabels.tableHeadBorderWidth : editorLabels.tableCellBorderWidth} min={0} max={20} step={0.1} value={width} onChange={(borderWidth) => updateSelectedSchema({ [group]: { ...style, borderWidth: { top: borderWidth, right: borderWidth, bottom: borderWidth, left: borderWidth } } })} />;
                            })}
                          </>
                        ) : null}
                        {['text', 'rectangle', 'ellipse', 'line', 'qrcode', 'code128'].includes(selectedSchema.schema.type) ? (
                          <ColorInput label={editorLabels.elementColor} value={String(selectedSchema.schema.type === 'text' ? (selectedSchema.schema.backgroundColor || '') : (selectedSchema.schema.color || selectedSchema.schema.barColor || '#111111'))} onChange={(color) => {
                            updateSelectedSchema(selectedSchema.schema.type === 'text' ? { backgroundColor: color } : ['qrcode', 'code128'].includes(selectedSchema.schema.type) ? { barColor: color } : { color });
                          }} />
                        ) : null}
                        {['rectangle', 'ellipse'].includes(selectedSchema.schema.type) ? <>
                          <ColorInput label={editorLabels.shapeBorderColor} value={String(selectedSchema.schema.borderColor || '#000000')} onChange={(borderColor) => updateSelectedSchema({ borderColor })} />
                          <NumberInput label={editorLabels.shapeBorderWidth} min={0} max={20} step={0.1} value={typeof selectedSchema.schema.borderWidth === 'number' ? selectedSchema.schema.borderWidth : 0} onChange={(borderWidth) => updateSelectedSchema({ borderWidth })} />
                        </> : null}
                        {['qrcode', 'code128'].includes(selectedSchema.schema.type) ? <ColorInput label={editorLabels.codeBackgroundColor} value={String(selectedSchema.schema.backgroundColor || '#ffffff')} onChange={(backgroundColor) => updateSelectedSchema({ backgroundColor })} /> : null}
                        <NumberInput label={editorLabels.rotation} min={0} max={360} value={selectedSchema.schema.rotate || 0} onChange={(rotate) => updateSelectedSchema({ rotate })} />
                        <Button icon={<Copy size={16} />} label={editorLabels.duplicate} onClick={duplicateSelectedSchema} variant='secondary' />
                        <Button icon={<Trash2 size={16} />} label={editorLabels.deleteElement} onClick={removeSelectedSchema} variant='destructive' />
                        </>}
                      </VStack>
                    </Card>
                  ) : null}
                </HStack>
              </LayoutContent>
            )}
          />
        ) : null}
      </main>
    </Theme>
  );
}
