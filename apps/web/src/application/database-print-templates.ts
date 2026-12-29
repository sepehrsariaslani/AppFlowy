import { FieldType } from '@/application/database-yjs/database.type';

import type { Schema, Template } from '@pdfme/common';

export const DATABASE_PRINT_TEMPLATES_VERSION = 1;
export const DATABASE_PRINT_TEMPLATES_PREFIX = 'af.database.print-templates.v1';
export const DATABASE_PRINT_TEMPLATES_LIMIT = 24;
export const DATABASE_PRINT_TEMPLATES_STORAGE_LIMIT_BYTES = 2_500_000;

export const DATABASE_PRINTABLE_FIELD_TYPES = new Set<FieldType>([
  FieldType.RichText,
  FieldType.Number,
  FieldType.DateTime,
  FieldType.SingleSelect,
  FieldType.MultiSelect,
  FieldType.Checkbox,
  FieldType.URL,
  FieldType.Checklist,
  FieldType.Summary,
  FieldType.Translate,
  FieldType.Time,
  FieldType.LastEditedTime,
  FieldType.CreatedTime,
  FieldType.Media,
  FieldType.Person,
  FieldType.Rollup,
  FieldType.CreatedBy,
  FieldType.LastEditedBy,
  FieldType.Formula,
]);

export interface DatabasePrintField {
  id: string;
  name: string;
  type: FieldType;
}

export interface DatabasePrintSubtableBindingColumn {
  fieldId: string;
  source: 'database' | 'local';
}

export interface DatabasePrintSubtableBinding {
  relationFieldId: string;
  columns: DatabasePrintSubtableBindingColumn[];
}

export function databasePrintFieldDescriptionKey(fieldId: string): string {
  return `@field-description:${fieldId}`;
}

export function databasePrintDatabaseDescriptionKey(): string {
  return '@database-description';
}

export function databasePrintRelatedFieldDescriptionKey(relationFieldId: string, fieldId: string): string {
  return `@related-description:${relationFieldId}:${fieldId}`;
}

export function databasePrintSubtableInputKey(relationFieldId: string, schemaName?: string): string {
  return schemaName ? `@subtable:${JSON.stringify([relationFieldId, schemaName])}` : `@subtable:${relationFieldId}`;
}

export function readDatabasePrintSubtableBinding(schema: Schema): DatabasePrintSubtableBinding | null {
  const raw = (schema as Schema & { appflowySubtableBinding?: unknown }).appflowySubtableBinding;

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const candidate = raw as { relationFieldId?: unknown; columns?: unknown };

  if (typeof candidate.relationFieldId !== 'string' || !candidate.relationFieldId || !Array.isArray(candidate.columns)) {
    return null;
  }

  const columns = candidate.columns.flatMap<DatabasePrintSubtableBindingColumn>((column) => {
    if (!column || typeof column !== 'object' || Array.isArray(column)) return [];
    const item = column as { fieldId?: unknown; source?: unknown };

    if (typeof item.fieldId !== 'string' || !item.fieldId) return [];
    if (item.source === 'database') return [{ fieldId: item.fieldId, source: 'database' }];
    if (item.source === 'local') return [{ fieldId: item.fieldId, source: 'local' }];

    return [];
  });

  return columns.length > 0 ? { relationFieldId: candidate.relationFieldId, columns } : null;
}

export interface DatabasePrintTemplate {
  id: string;
  name: string;
  template: Template;
  createdAt: number;
  updatedAt: number;
}

export interface DatabasePrintTemplateRecord {
  id: string;
  name: string;
  template?: Template;
  revision?: number;
  createdAt: number;
  updatedAt: number;
}

export interface DatabasePrintTemplateStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export interface DatabasePrintTemplateSchemaNames {
  pageName?: (pageNumber: number) => string;
  labelName?: (field: DatabasePrintField) => string;
  valueName?: (field: DatabasePrintField) => string;
}

export function getDatabasePrintTemplateStorage(): DatabasePrintTemplateStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function asIdPart(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();

  return text === '' ? null : text;
}

export function databasePrintTemplatesStorageKey(
  workspaceId: string | null | undefined,
  userId: string | number | null | undefined,
  databaseId: string | null | undefined
): string | null {
  const parts = [asIdPart(workspaceId), asIdPart(userId), asIdPart(databaseId)];

  if (parts.some((part) => part === null)) return null;
  return [DATABASE_PRINT_TEMPLATES_PREFIX, ...parts].join(':');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isTemplate(value: unknown): value is Template {
  if (!isRecord(value) || !Array.isArray(value.schemas) || value.schemas.length < 1 || value.schemas.length > 32) {
    return false;
  }

  const basePdf = value.basePdf;
  const hasUsableBasePdf = typeof basePdf === 'string' || (isRecord(basePdf) &&
    typeof basePdf.width === 'number' && Number.isFinite(basePdf.width) && basePdf.width > 0 &&
    typeof basePdf.height === 'number' && Number.isFinite(basePdf.height) && basePdf.height > 0 &&
    Array.isArray(basePdf.padding) && basePdf.padding.length === 4 &&
    basePdf.padding.every((padding) => typeof padding === 'number' && Number.isFinite(padding) && padding >= 0));

  return hasUsableBasePdf && value.schemas.every((page) => Array.isArray(page) && page.length <= 512);
}

function isDatabasePrintTemplate(value: unknown): value is DatabasePrintTemplate {
  return isRecord(value) && typeof value.id === 'string' && value.id.length > 0 && value.id.length <= 128 &&
    typeof value.name === 'string' && value.name.trim().length > 0 && value.name.length <= 120 &&
    isTemplate(value.template) && Number.isFinite(value.createdAt) && Number.isFinite(value.updatedAt);
}

export function parseDatabasePrintTemplates(raw: string | null): DatabasePrintTemplate[] {
  if (!raw) return [];

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!isRecord(parsed) || parsed.version !== DATABASE_PRINT_TEMPLATES_VERSION || !Array.isArray(parsed.templates)) {
      return [];
    }

    return parsed.templates.filter(isDatabasePrintTemplate).slice(0, DATABASE_PRINT_TEMPLATES_LIMIT);
  } catch {
    return [];
  }
}

export function readDatabasePrintTemplates(
  storage: DatabasePrintTemplateStorage | null,
  storageKey: string | null
): DatabasePrintTemplate[] {
  if (!storage || !storageKey) return [];

  try {
    return parseDatabasePrintTemplates(storage.getItem(storageKey));
  } catch {
    return [];
  }
}

export function encodeDatabasePrintTemplate(template: Template): Template {
  const basePdf = template.basePdf;

  if (basePdf instanceof ArrayBuffer) {
    const bytes = new Uint8Array(basePdf);

    return { ...template, basePdf: `data:application/pdf;base64,${bytesToBase64(bytes)}` };
  }

  if (ArrayBuffer.isView(basePdf)) {
    const bytes = new Uint8Array(basePdf.buffer, basePdf.byteOffset, basePdf.byteLength);

    return { ...template, basePdf: `data:application/pdf;base64,${bytesToBase64(bytes)}` };
  }

  return template;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }

  return btoa(binary);
}

export function writeDatabasePrintTemplates(
  storage: DatabasePrintTemplateStorage | null,
  storageKey: string | null,
  templates: DatabasePrintTemplate[]
): boolean {
  if (!storage || !storageKey || templates.length > DATABASE_PRINT_TEMPLATES_LIMIT || templates.some((item) => !isDatabasePrintTemplate(item))) {
    return false;
  }

  try {
    const encoded = JSON.stringify({
      version: DATABASE_PRINT_TEMPLATES_VERSION,
      templates: templates.map((item) => ({ ...item, template: encodeDatabasePrintTemplate(item.template) })),
    });

    if (new TextEncoder().encode(encoded).byteLength > DATABASE_PRINT_TEMPLATES_STORAGE_LIMIT_BYTES) return false;
    storage.setItem(storageKey, encoded);
    return true;
  } catch {
    return false;
  }
}

function printableSchema(
  name: string,
  content: string,
  position: { x: number; y: number },
  size: { width: number; height: number },
  fontSize: number,
  appflowyFieldId?: string
): Schema {
  return {
    name,
    type: 'text',
    content,
    position,
    width: size.width,
    height: size.height,
    fontName: 'Peyda',
    fontSize,
    alignment: 'right',
    verticalAlignment: 'middle',
    lineHeight: 1.15,
    characterSpacing: 0,
    fontColor: '#111111',
    backgroundColor: '',
    ...(appflowyFieldId ? { appflowyFieldId } : {}),
  } as Schema;
}

export function createDefaultDatabasePrintTemplate(
  fields: DatabasePrintField[],
  schemaNames: DatabasePrintTemplateSchemaNames = {}
): Template {
  const supportedFields = fields
    .filter((field) => DATABASE_PRINTABLE_FIELD_TYPES.has(field.type) && field.id.trim() !== '')
    .slice(0, 512);
  const fieldsPerPage = 16;
  const fieldPages: DatabasePrintField[][] = [];

  for (let index = 0; index < supportedFields.length; index += fieldsPerPage) {
    fieldPages.push(supportedFields.slice(index, index + fieldsPerPage));
  }

  if (fieldPages.length === 0) fieldPages.push([]);

  const schemas = fieldPages.map((pageFields, pageIndex) => {
    const pageSchemas: Schema[] = [
      printableSchema(
        schemaNames.pageName?.(pageIndex + 1) ?? `af_print_page_${pageIndex + 1}`,
        '',
        { x: 14, y: 10 },
        { width: 182, height: 7 },
        10
      ),
    ];

    pageFields.forEach((field, index) => {
      const column = index % 2;
      const row = Math.floor(index / 2);
      const x = column === 0 ? 108 : 14;
      const y = 24 + row * 32;

      pageSchemas.push(
        printableSchema(
          schemaNames.labelName?.(field) ?? `af_label_${field.id}`,
          field.name,
          { x, y },
          { width: 88, height: 7 },
          9
        ),
        printableSchema(
          schemaNames.valueName?.(field) ?? `af_field_${field.id}`,
          field.name,
          { x, y: y + 8 },
          { width: 88, height: 20 },
          12,
          field.id
        )
      );
    });

    return pageSchemas;
  });

  return {
    basePdf: { width: 210, height: 297, padding: [12, 12, 12, 12] },
    schemas,
  };
}

export function buildDatabasePrintInput(template: Template, fieldValues: Record<string, string>): Record<string, string> {
  const input: Record<string, string> = {};

  template.schemas.flat().forEach((schema) => {
    const subtable = readDatabasePrintSubtableBinding(schema);

    if (subtable) {
      input[schema.name] = fieldValues[databasePrintSubtableInputKey(subtable.relationFieldId, schema.name)]
        ?? fieldValues[databasePrintSubtableInputKey(subtable.relationFieldId)] ?? '[]';
      return;
    }

    const descriptionFieldId = (schema as Schema & { appflowyDescriptionFieldId?: unknown }).appflowyDescriptionFieldId;
    const relatedDescription = (schema as Schema & { appflowyRelatedDescription?: unknown }).appflowyRelatedDescription;
    const isDatabaseDescription = (schema as Schema & { appflowyDatabaseDescription?: unknown }).appflowyDatabaseDescription;

    if (typeof descriptionFieldId === 'string') {
      input[schema.name] = fieldValues[databasePrintFieldDescriptionKey(descriptionFieldId)] ?? '';
      return;
    }

    if (relatedDescription && typeof relatedDescription === 'object' && !Array.isArray(relatedDescription)) {
      const source = relatedDescription as { relationFieldId?: unknown; fieldId?: unknown };

      if (typeof source.relationFieldId === 'string' && typeof source.fieldId === 'string') {
        input[schema.name] = fieldValues[databasePrintRelatedFieldDescriptionKey(source.relationFieldId, source.fieldId)] ?? '';
        return;
      }
    }

    if (isDatabaseDescription === true) {
      input[schema.name] = fieldValues[databasePrintDatabaseDescriptionKey()] ?? '';
      return;
    }

    const linkedFieldId = (schema as Schema & { appflowyFieldId?: unknown }).appflowyFieldId;
    const fieldId = typeof linkedFieldId === 'string'
      ? linkedFieldId
      : schema.name.startsWith('af_field_')
        ? schema.name.slice('af_field_'.length)
        : undefined;

    if (fieldId) {
      input[schema.name] = fieldValues[fieldId] ?? '';
    } else if (!schema.readOnly && typeof schema.content === 'string') {
      input[schema.name] = schema.content;
    }
  });

  return input;
}

