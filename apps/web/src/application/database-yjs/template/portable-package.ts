import { FieldType } from '@/application/database-yjs/database.type';
import { parseSelectOptionTypeOptions } from '@/application/database-yjs/fields';
import { YjsDatabaseKey, type YDatabase } from '@/application/types';

import type { TemplateCellValue } from './types';

export const MAX_PORTABLE_TEMPLATE_BYTES = 1024 * 1024;
const MAX_FIELDS = 200;
const MAX_TEMPLATES = 100;
const FORMAT = 'appflowy.database_row_templates';

type Option = { id: string; name: string };
export type PortableField = { id: string; name: string; type: FieldType; options?: readonly Option[] };
export type ImportedPortableTemplate = {
  name: string;
  defaultCells: Record<string, TemplateCellValue>;
  bodyMarkdown?: string;
};
export class PortableTemplateError extends Error {
  constructor(readonly reason: 'invalid' | 'unsupported' | 'unmapped') {
    super(reason);
  }
}

function record(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function exactKeys(input: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(input).every((key) => keys.includes(key));
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 256;
}

function validName(value: unknown, max: number): value is string {
  return typeof value === 'string' && Boolean(value.trim()) && value.length <= max;
}

function optionsFrom(source: unknown): Option[] {
  if (!Array.isArray(source) || source.length > 500) throw new PortableTemplateError('invalid');
  const ids = new Set<string>();

  return source.map((option) => {
    if (!record(option) || !exactKeys(option, ['id', 'name']) || !validId(option.id) ||
      !validName(option.name, 500) || ids.has(option.id)) throw new PortableTemplateError('invalid');
    ids.add(option.id);
    return { id: option.id, name: option.name };
  });
}

function isSelect(type: FieldType) {
  return type === FieldType.SingleSelect || type === FieldType.MultiSelect;
}

function sourceFields(raw: Record<string, unknown>): Map<string, PortableField> {
  const result = new Map<string, PortableField>();

  for (const [id, schema] of Object.entries(raw)) {
    if (!validId(id) || !record(schema) || !validName(schema.name, 500) || typeof schema.type !== 'number' ||
      !Number.isInteger(schema.type) || schema.type < FieldType.RichText || schema.type > FieldType.Media) {
      throw new PortableTemplateError('invalid');
    }
    const type = schema.type as FieldType;
    const keys = ['name', 'type'];

    if (isSelect(type)) keys.push('options');
    if (type === FieldType.Relation) {
      keys.push('relation_database_id');
      if (!validId(schema.relation_database_id)) throw new PortableTemplateError('invalid');
    }
    if (!exactKeys(schema, keys)) throw new PortableTemplateError('invalid');
    result.set(id, { id, name: schema.name.trim(), type, options: isSelect(type) ? optionsFrom(schema.options) : undefined });
  }
  return result;
}

export function readPortableTargetFields(database: YDatabase): PortableField[] {
  const fields = database.get(YjsDatabaseKey.fields);

  return Array.from(fields?.entries() ?? [], ([id, field]) => {
    const type = Number(field.get(YjsDatabaseKey.type)) as FieldType;

    return {
      id,
      name: String(field.get(YjsDatabaseKey.name) ?? '').trim(),
      type,
      options: isSelect(type) ? parseSelectOptionTypeOptions(field).options.map(({ id, name }) => ({ id, name })) : undefined,
    };
  });
}

function normalizedNumber(value: unknown): string {
  if (typeof value !== 'string') throw new PortableTemplateError('invalid');
  const text = value.trim()
    .replace(/[۰-۹٠-٩]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'.indexOf(digit) % 10))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');

  // Grouped input is accepted only when every group is well formed.
  if (text.includes(',') && !/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text)) {
    throw new PortableTemplateError('invalid');
  }
  const raw = text.replace(/,/g, '');

  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) || !Number.isFinite(Number(raw))) {
    throw new PortableTemplateError('invalid');
  }
  return raw;
}

function parsePortableDate(value: unknown): number {
  if (typeof value !== 'string') throw new PortableTemplateError('invalid');
  const match = /^(\d{4}-\d{2}-\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?)?$/.exec(value);

  if (!match) throw new PortableTemplateError('invalid');
  const day = new Date(match[1] + 'T00:00:00.000Z');

  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== match[1]) {
    throw new PortableTemplateError('invalid');
  }
  // Dart parses both zone-less forms in local time. JS treats the date-only
  // form as UTC, so make local midnight explicit before converting to seconds.
  const milliseconds = Date.parse(value.includes('T') ? value : value + 'T00:00:00');

  if (!Number.isFinite(milliseconds)) throw new PortableTemplateError('invalid');
  return Math.trunc(milliseconds / 1000);
}

function convertValue(value: unknown, source: PortableField, target: PortableField, sameView: boolean): TemplateCellValue {
  const invalid = () => new PortableTemplateError('invalid');

  switch (source.type) {
    case FieldType.RichText:
      if (typeof value !== 'string' || !value.trim()) throw invalid();
      return { type: 'text', value: value.trim() };
    case FieldType.Number:
      return { type: 'number', value: normalizedNumber(value) };
    case FieldType.DateTime:
      return { type: 'date_time', value: parsePortableDate(value) };
    case FieldType.Checkbox:
      if (typeof value !== 'boolean') throw invalid();
      return { type: 'checkbox', value };
    case FieldType.URL: {
      if (typeof value !== 'string' || !value.trim()) throw invalid();
      let url: URL;

      try {
        const raw = value.trim();

        url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
      } catch {
        throw invalid();
      }
      if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) throw invalid();
      return { type: 'url', value: url.href };
    }
    case FieldType.SingleSelect:
    case FieldType.MultiSelect: {
      const ids = source.type === FieldType.SingleSelect ? [value] : value;

      if (!Array.isArray(ids) || !ids.length || ids.length > 500 || new Set(ids).size !== ids.length) throw invalid();
      const mapped = ids.map((id) => {
        const from = source.options?.find((option) => option.id === id);

        if (!from) throw invalid();
        if (sameView && source.id === target.id && target.options?.some((option) => option.id === id)) return from.id;
        const matches = target.options?.filter((option) => option.name === from.name) ?? [];

        if (matches.length !== 1) throw new PortableTemplateError('unmapped');
        return matches[0].id;
      });

      if (new Set(mapped).size !== mapped.length) throw new PortableTemplateError('unmapped');
      return { type: 'select', value: mapped };
    }
    default:
      // Never silently drop document bodies, relation targets or unsupported defaults.
      throw new PortableTemplateError('unsupported');
  }
}

export function readPortableTemplatePackage(
  input: string,
  currentViewId: string,
  targets: readonly PortableField[]
): ImportedPortableTemplate[] {
  if (new Blob([input]).size > MAX_PORTABLE_TEMPLATE_BYTES) throw new PortableTemplateError('invalid');
  let value: unknown;

  try { value = JSON.parse(input); } catch { throw new PortableTemplateError('invalid'); }

  if (!record(value) || !exactKeys(value, ['format', 'version', 'source_view_id', 'fields', 'templates']) ||
    value.format !== FORMAT || value.version !== 1 || !validId(value.source_view_id) ||
    !record(value.fields) || Object.keys(value.fields).length > MAX_FIELDS ||
    !Array.isArray(value.templates) || !value.templates.length || value.templates.length > MAX_TEMPLATES) {
    throw new PortableTemplateError('invalid');
  }
  const sources = sourceFields(value.fields);
  const sameView = currentViewId === value.source_view_id;
  const usedIds = new Set<string>();

  return value.templates.map((item) => {
    if (!record(item) || !exactKeys(item, ['id', 'name', 'description', 'body_markdown', 'values']) ||
      !validId(item.id) || usedIds.has(item.id) || !validName(item.name, 120) ||
      typeof item.description !== 'string' || item.description.length > 2000 ||
      typeof item.body_markdown !== 'string' || item.body_markdown.length > 100000 ||
      !record(item.values) || Object.keys(item.values).length > MAX_FIELDS) throw new PortableTemplateError('invalid');
    if (item.description.trim()) throw new PortableTemplateError('unsupported');
    usedIds.add(item.id);
    const cells = new Map<string, TemplateCellValue>();

    for (const [fieldId, raw] of Object.entries(item.values)) {
      const source = sources.get(fieldId);

      if (!source) throw new PortableTemplateError('invalid');
      const direct = sameView ? targets.find(({ id, type }) => id === fieldId && type === source.type) : undefined;
      const matches = targets.filter(({ name, type }) => name === source.name && type === source.type);
      const unambiguousSource = Array.from(sources.values()).filter(({ name, type }) =>
        name === source.name && type === source.type).length === 1;
      const target = direct ?? (unambiguousSource && matches.length === 1 ? matches[0] : undefined);

      if (!target || cells.has(target.id)) throw new PortableTemplateError('unmapped');
      cells.set(target.id, convertValue(raw, source, target, sameView));
    }
    return {
      name: item.name.trim(),
      defaultCells: Object.fromEntries(cells),
      ...(item.body_markdown.trim() ? { bodyMarkdown: item.body_markdown } : {}),
    };
  });
}


export function writePortableTemplatePackage(
  viewId: string,
  fields: readonly PortableField[],
  template: { templateId: string; name: string; defaultCells: Record<string, TemplateCellValue> },
  bodyMarkdown = ''
): string {
  const usedFields = new Map<string, Record<string, unknown>>();
  const values = new Map<string, unknown>();

  for (const [fieldId, cell] of Object.entries(template.defaultCells)) {
    const field = fields.find(({ id }) => id === fieldId);

    if (!field) throw new PortableTemplateError('unmapped');
    let raw: unknown;

    switch (cell.type) {
      case 'text':
      case 'number':
      case 'url':
      case 'checkbox':
        raw = cell.value;
        break;
      case 'date_time': {
        const date = new Date(cell.value * 1000);

        if (field.type !== FieldType.DateTime || !Number.isSafeInteger(cell.value) || !Number.isFinite(date.getTime())) {
          throw new PortableTemplateError('invalid');
        }
        raw = date.toISOString();
        break;
      }
      case 'select':
        if (field.type === FieldType.SingleSelect && cell.value.length !== 1) throw new PortableTemplateError('invalid');
        raw = field.type === FieldType.SingleSelect ? cell.value[0] : cell.value;
        break;
      default:
        throw new PortableTemplateError('unsupported');
    }

    const reconstructed = convertValue(raw, field, field, true);

    if (reconstructed.type !== cell.type) throw new PortableTemplateError('unsupported');
    usedFields.set(fieldId, {
      name: field.name,
      type: field.type,
      ...(isSelect(field.type) ? { options: field.options ?? [] } : {}),
    });
    values.set(fieldId, raw);
  }

  const output = JSON.stringify({
    format: FORMAT,
    version: 1,
    source_view_id: viewId,
    fields: Object.fromEntries(usedFields),
    templates: [{
      id: template.templateId, name: template.name, description: '', body_markdown: bodyMarkdown,
      values: Object.fromEntries(values),
    }],
  }, null, 2);

  // Export must remain readable by the portable package contract, not just have valid JSON.
  readPortableTemplatePackage(output, viewId, fields);
  return output;
}
