import type { PrintSubtableSource } from '@/app/canvas-editor/contracts';
import type { DatabasePrintField } from '@/application/database-print-templates';
import { FieldType } from '@/application/database-yjs/database.type';
import type { Schema, Template } from '@pdfme/common';

export const PRINT_PRESETS = ['salesInvoice', 'purchaseInvoice', 'quotation', 'receipt'] as const;
export type PrintPreset = typeof PRINT_PRESETS[number];
export const PRESET_FIELDS = ['number', 'date', 'party', 'address', 'total', 'notes'] as const;
export type PresetField = typeof PRESET_FIELDS[number];
export type PresetBindings = Partial<Record<PresetField, string>>;
export type PresetLabels = Record<string, string>;

const aliases: Record<PresetField, string[]> = {
  number: ['شماره فاکتور', 'شماره صورتحساب', 'شماره', 'invoice number', 'invoice no', 'number', 'reference'],
  date: ['تاریخ فاکتور', 'تاریخ', 'invoice date', 'date'],
  party: ['نام مشتری', 'مشتری', 'خریدار', 'فروشنده', 'تامین کننده', 'customer', 'customer name', 'buyer', 'supplier', 'vendor', 'name'],
  address: ['آدرس', 'نشانی', 'آدرس مشتری', 'address', 'customer address'],
  total: ['جمع کل', 'مبلغ کل', 'مبلغ نهایی', 'total', 'total amount', 'grand total'],
  notes: ['توضیحات', 'یادداشت', 'شرح', 'notes', 'description', 'memo'],
};

function normalizedName(value: string) {
  return value.toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\s\u200c_-]+/g, ' ').trim();
}

function accepts(key: PresetField, field: DatabasePrintField) {
  if (key === 'date') return [FieldType.DateTime, FieldType.CreatedTime, FieldType.LastEditedTime, FieldType.RichText].includes(field.type);
  if (key === 'total') return [FieldType.Number, FieldType.Formula, FieldType.Rollup, FieldType.RichText].includes(field.type);
  return true;
}

export function matchPrintPresetFields(fields: DatabasePrintField[], preset: PrintPreset = 'salesInvoice'): PresetBindings {
  const result: PresetBindings = {};
  const used = new Set<string>();

  PRESET_FIELDS.forEach((key) => {
    const partyAliases = preset === 'purchaseInvoice'
      ? ['فروشنده', 'تامین کننده', 'supplier', 'vendor', 'name']
      : ['نام مشتری', 'مشتری', 'خریدار', 'customer', 'customer name', 'buyer', 'name'];
    const candidates = fields.filter((field) => !used.has(field.id) && accepts(key, field) &&
      (key === 'party' ? partyAliases : aliases[key]).some((alias) => normalizedName(alias) === normalizedName(field.name)));

    if (candidates.length === 1) {
      result[key] = candidates[0].id;
      used.add(candidates[0].id);
    }
  });
  return result;
}

export function canBindPrintPresetField(key: PresetField, field: DatabasePrintField) {
  return accepts(key, field);
}

function textSchema(name: string, content: string, x: number, y: number, width: number, height: number, fontSize: number, fieldId?: string): Schema {
  return {
    name, type: 'text', content, position: { x, y }, width, height, fontName: 'Peyda', fontSize,
    alignment: 'right', verticalAlignment: 'middle', lineHeight: 1.15, characterSpacing: 0,
    fontColor: '#222222', backgroundColor: '', ...(fieldId ? { appflowyFieldId: fieldId } : {}),
  } as Schema;
}

function tableSchema(head: string[], source?: PrintSubtableSource): Schema {
  const fields = source?.fields.slice(0, 6);
  const columns = fields?.length ? fields.map((field) => field.name) : head;
  const padding = { top: 2, right: 2, bottom: 2, left: 2 };
  const styles = { fontName: 'Peyda', alignment: 'right', verticalAlignment: 'middle', fontSize: 9,
    lineHeight: 1.15, characterSpacing: 0, fontColor: '#222222', padding };

  return {
    name: 'invoice_items', type: 'table', position: { x: 14, y: 92 }, width: 182, height: 45,
    content: JSON.stringify([columns.map(() => '')]), showHead: true, repeatHead: true, head: columns,
    headWidthPercentages: columns.map(() => 100 / columns.length),
    tableStyles: { borderColor: '#B9C1CA', borderWidth: 0.25 },
    headStyles: { ...styles, backgroundColor: '#E8EDF2', borderColor: '#B9C1CA', borderWidth: { top: 0, right: 0, bottom: 0, left: 0 } },
    bodyStyles: { ...styles, backgroundColor: '#FFFFFF', alternateBackgroundColor: '#F6F8FA',
      borderColor: '#D5DBE1', borderWidth: { top: 0.15, right: 0.15, bottom: 0.15, left: 0.15 } },
    columnStyles: {},
    ...(source && fields?.length ? { appflowySubtableBinding: { relationFieldId: source.relationFieldId,
      columns: fields.map(({ id, source: fieldSource }) => ({ fieldId: id, source: fieldSource })) } } : {}),
  } as Schema;
}

export function createDatabasePrintPreset(preset: PrintPreset, labels: PresetLabels, bindings: PresetBindings = {}, source?: PrintSubtableSource): Template {
  const schemas: Schema[] = [textSchema('invoice_title', labels[preset] || '', 14, 12, 182, 15, 20)];
  const positions: Record<PresetField, [number, number, number]> = {
    number: [108, 36, 88], date: [14, 36, 88], party: [108, 55, 88],
    address: [14, 55, 88], total: [108, 158, 88], notes: [14, 180, 182],
  };

  PRESET_FIELDS.forEach((key) => {
    const [x, y, width] = positions[key];

    schemas.push(textSchema(`label_${key}`, labels[key] || '', x, y, width, 7, 9));
    schemas.push(textSchema(`value_${key}`, '', x, y + 7, width, key === 'notes' ? 28 : 10, 12, bindings[key]));
  });
  if (preset !== 'receipt') schemas.push(tableSchema(['amount', 'price', 'quantity', 'item'].map((key) => labels[key] || ''), source));
  return { basePdf: { width: 210, height: 297, padding: [12, 12, 12, 12] }, schemas: [schemas] };
}

// Preview uses synthetic values only. They are never part of a saved template.
export function createPrintPresetSample(preset: PrintPreset, labels: PresetLabels): { template: Template; values: Record<string, string> } {
  const bindings = Object.fromEntries(PRESET_FIELDS.map((key) => [key, `sample_${key}`]));
  const template = createDatabasePrintPreset(preset, labels, bindings);
  const values = Object.fromEntries(PRESET_FIELDS.map((key) => [`sample_${key}`, labels[`sample_${key}`] || '']));
  const table = template.schemas[0].find((schema) => schema.name === 'invoice_items');

  if (table) table.content = JSON.stringify([
    ['sample_amount', 'sample_price', 'sample_quantity', 'sample_item'].map((key) => labels[key] || ''),
    ['sample_amount2', 'sample_price2', 'sample_quantity2', 'sample_item2'].map((key) => labels[key] || ''),
  ]);
  return { template, values };
}
