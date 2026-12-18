import dayjs from 'dayjs';
import { v5 as uuidv5 } from 'uuid';
import * as Y from 'yjs';

import { ensureChildTableSchema, type ChildTableSchemaIds } from '@/application/database-yjs/child-table-schema';
import { CalculationType, FieldType, RollupDisplayMode } from '@/application/database-yjs/database.type';
import { addFieldToAllViews } from '@/application/database-yjs/dispatch/relation';
import { NumberFormat } from '@/application/database-yjs/fields/number/number.type';
import { parseRollupTypeOption } from '@/application/database-yjs/fields/rollup/parse';
import { createRollupField } from '@/application/database-yjs/fields/rollup/utils';
import { getTypeOptions } from '@/application/database-yjs/fields/type_option';
import { type YDatabase, type YDatabaseField, type YDatabaseFieldTypeOption, type YMapFieldTypeOption, YjsDatabaseKey as K } from '@/application/types';

export interface InvoiceLineItemSchemaIds extends ChildTableSchemaIds {
  description: string;
  unit: string;
  percentDiscount: string;
  discount: string;
  amount: string;
}

/** IDs are stable across retries and independent of the interface language. */
export function invoiceLineItemSchemaIds(destinationId: string, productFieldId: string): InvoiceLineItemSchemaIds {
  const id = (name: string) => uuidv5(`${destinationId}:${productFieldId}:${name}`, uuidv5.URL);

  return {
    product: id('product'),
    quantity: id('quantity'),
    unitPrice: id('unit-price'),
    description: id('description'),
    unit: id('unit'),
    percentDiscount: id('percent-discount'),
    discount: id('discount'),
    amount: id('amount'),
  };
}

function createField(id: string, name: string, type: FieldType, options?: Record<string, unknown>): YDatabaseField {
  const field = new Y.Map() as YDatabaseField;
  const typeOptions = new Y.Map() as YDatabaseFieldTypeOption;
  const option = new Y.Map() as YMapFieldTypeOption;
  const timestamp = String(dayjs().unix());

  field.set(K.id, id);
  field.set(K.name, name);
  field.set(K.type, type);
  field.set(K.created_at, timestamp);
  field.set(K.last_modified, timestamp);
  field.set(K.is_primary, false);
  field.set(K.icon, '');
  Object.entries(options ?? {}).forEach(([key, value]) => option.set(key as K, value));
  typeOptions.set(String(type), option);
  field.set(K.type_option, typeOptions);
  return field;
}

/** A checked box interprets the discount as a percentage, otherwise as a fixed amount. */
export function invoiceLineAmountFormula(ids: InvoiceLineItemSchemaIds): string {
  const prop = (id: string) => `prop("${id}")`;
  const quantity = prop(ids.quantity);
  const price = prop(ids.unitPrice);
  const rawDiscount = prop(ids.discount);
  const discount = `if(empty(${rawDiscount}), 0, ${rawDiscount})`;
  const percent = prop(ids.percentDiscount);
  const gross = `(${quantity} * ${price})`;

  // Invalid inputs have no amount. Do not silently clamp an invalid invoice.
  return `if(empty(${quantity}) or empty(${price}) or ${quantity} < 0 or ${price} < 0 or ${discount} < 0 or (${percent} and ${discount} > 100) or (not(${percent}) and ${discount} > ${gross}), empty(), round(${gross} - if(${percent}, ${gross} * ${discount} / 100, ${discount}), 2))`;
}

export const INVOICE_TOTAL_KEY = 'hambaftInvoiceTotalV1';

/** Create a normal Rollup over the complete relation, using the line amount. */
export function ensureInvoiceTotalField(database: YDatabase, relationId: string, amountId: string, name: string): void {
  const fields = database.get(K.fields);

  if (!fields || Number(fields.get(relationId)?.get(K.type)) !== FieldType.Relation) {
    throw new Error('Invoice relation is unavailable');
  }

  const id = uuidv5(`${database.get(K.id)}:${relationId}:invoice-total`, uuidv5.URL);
  const current = fields.get(id);

  if (current) {
    const option = Number(current.get(K.type)) === FieldType.Rollup ? parseRollupTypeOption(current) : undefined;

    if (!option || option.relation_field_id !== relationId || option.target_field_id !== amountId ||
        option.calculation_type !== CalculationType.Sum) throw new Error('Invoice total identity conflicts');
    return;
  }

  const field = createRollupField(id);

  field.set(K.name, name);
  field.set(INVOICE_TOTAL_KEY, 'v1');
  fields.set(id, field);
  const options = getTypeOptions(field, FieldType.Rollup);

  if (!options) throw new Error('Invoice total options are unavailable');
  options.set(K.relation_field_id, relationId);
  options.set(K.target_field_id, amountId);
  options.set(K.calculation_type, CalculationType.Sum);
  options.set(K.show_as, RollupDisplayMode.Calculated);
  addFieldToAllViews(database, id);
}

export function ensureInvoiceLineItemSchema(
  database: YDatabase,
  productDatabaseId: string,
  ids: InvoiceLineItemSchemaIds,
  labels: Record<keyof InvoiceLineItemSchemaIds, string>
): void {
  if (new Set(Object.values(ids)).size !== Object.keys(ids).length || Object.values(ids).some((id) => !id)) {
    throw new Error('Invoice line item field identities are incomplete');
  }

  const fields = database.get(K.fields);

  if (!fields) throw new Error('Invoice line item fields are unavailable');
  const extra: Array<[keyof InvoiceLineItemSchemaIds, FieldType, Record<string, unknown>?]> = [
    ['description', FieldType.RichText],
    ['unit', FieldType.RichText],
    ['percentDiscount', FieldType.Checkbox],
    ['discount', FieldType.Number, { [K.format]: NumberFormat.Num }],
    ['amount', FieldType.Formula, { [K.expression]: invoiceLineAmountFormula(ids), [K.format]: NumberFormat.Num }],
  ];

  // Validate all existing fields before writing anything. Retain user edits to
  // names, formulas, and layout when setup is retried.
  for (const [key, type] of extra) {
    const field = fields.get(ids[key]);

    if (field && Number(field.get(K.type)) !== type) throw new Error('Invoice line item field identity conflicts');
  }

  ensureChildTableSchema(database, productDatabaseId, {
    product: ids.product, quantity: ids.quantity, unitPrice: ids.unitPrice,
  }, labels);
  const added: string[] = [];

  for (const [key, type, options] of extra) {
    if (!fields.has(ids[key])) {
      fields.set(ids[key], createField(ids[key], labels[key], type, options));
      added.push(ids[key]);
    }

    addFieldToAllViews(database, ids[key]);
  }

  for (const role of ['description', 'unit', 'unitPrice'] as const) {
    fields.get(ids[role])?.set('hambaftInvoiceFieldRoleV1', role);
  }

  // Put the new columns next to the original line-item columns on first setup.
  if (added.length === extra.length) {
    const orderedIds = [ids.product, ids.description, ids.quantity, ids.unit, ids.unitPrice, ids.percentDiscount, ids.discount, ids.amount];

    database.get(K.views)?.forEach((view) => {
      const orders = view.get(K.field_orders);

      if (!(orders instanceof Y.Array)) return;
      const wanted = new Set(orderedIds);
      const current = orders.toArray();

      orders.delete(0, orders.length);
      orders.insert(0, [...orderedIds.map((id) => ({ id })), ...current.filter((item) => !wanted.has(item.id))]);
    });
  }
}
