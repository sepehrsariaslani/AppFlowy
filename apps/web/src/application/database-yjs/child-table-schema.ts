import dayjs from 'dayjs';
import * as Y from 'yjs';

import { FieldType, FieldVisibility } from '@/application/database-yjs/database.type';
import { addFieldToAllViews } from '@/application/database-yjs/dispatch/relation';
import { NumberFormat } from '@/application/database-yjs/fields/number/number.type';
import { RelationLimit } from '@/application/database-yjs/fields/relation/relation.type';
import { createRelationField } from '@/application/database-yjs/fields/relation/utils';
import type { YDatabase, YDatabaseField, YDatabaseFieldSetting, YDatabaseFieldSettings, YDatabaseFieldTypeOption, YMapFieldTypeOption } from '@/application/types';
import { YjsDatabaseKey as K } from '@/application/types';

export interface ChildTableSchemaIds {
  product: string;
  quantity: string;
  unitPrice: string;
}

function createNumberField(id: string, name: string): YDatabaseField {
  const field = new Y.Map() as YDatabaseField;
  const typeOptions = new Y.Map() as YDatabaseFieldTypeOption;
  const numberOptions = new Y.Map() as YMapFieldTypeOption;
  const timestamp = String(dayjs().unix());

  field.set(K.id, id);
  field.set(K.name, name);
  field.set(K.type, FieldType.Number);
  field.set(K.created_at, timestamp);
  field.set(K.last_modified, timestamp);
  field.set(K.is_primary, false);
  field.set(K.icon, '');
  numberOptions.set(K.format, NumberFormat.Num);
  typeOptions.set(String(FieldType.Number), numberOptions);
  field.set(K.type_option, typeOptions);
  return field;
}

function requireExistingField(field: YDatabaseField | undefined, id: string, type: FieldType, target?: string): void {
  if (!field || Number(field.get(K.type)) !== type) throw new Error('Child table field identity conflicts with the saved schema');

  if (target) {
    const typeOptions = field.get(K.type_option)?.get(String(FieldType.Relation)) as YMapFieldTypeOption | undefined;

    if (typeOptions?.get(K.database_id) !== target) throw new Error('Child table relation target changed');
  }
}

/** Add the Frappe-like line-item fields to a normal AppFlowy database, idempotently. */
export function ensureChildTableSchema(
  database: YDatabase,
  productDatabaseId: string,
  ids: ChildTableSchemaIds,
  labels: { product: string; quantity: string; unitPrice: string }
): void {
  if (!productDatabaseId || !ids.product || !ids.quantity || !ids.unitPrice ||
      new Set(Object.values(ids)).size !== 3) throw new Error('Child table schema identity is incomplete');

  const fields = database.get(K.fields);

  if (!fields) throw new Error('Child database fields are unavailable');

  const existingProduct = fields.get(ids.product) as YDatabaseField | undefined;
  const existingQuantity = fields.get(ids.quantity) as YDatabaseField | undefined;
  const existingUnitPrice = fields.get(ids.unitPrice) as YDatabaseField | undefined;
  const initializeLayout = !existingProduct && !existingQuantity && !existingUnitPrice;

  if (existingProduct) requireExistingField(existingProduct, ids.product, FieldType.Relation, productDatabaseId);
  if (existingQuantity) requireExistingField(existingQuantity, ids.quantity, FieldType.Number);
  if (existingUnitPrice) requireExistingField(existingUnitPrice, ids.unitPrice, FieldType.Number);

  if (!existingProduct) fields.set(ids.product, createRelationField(ids.product, {
    name: labels.product,
    database_id: productDatabaseId,
    source_limit: RelationLimit.OneOnly,
  }));
  if (!existingQuantity) fields.set(ids.quantity, createNumberField(ids.quantity, labels.quantity));
  if (!existingUnitPrice) fields.set(ids.unitPrice, createNumberField(ids.unitPrice, labels.unitPrice));

  for (const id of Object.values(ids)) addFieldToAllViews(database, id);

  const primaryId = Array.from(fields.keys()).find((id) => fields.get(id)?.get(K.is_primary) === true);
  const views = database.get(K.views);

  views?.forEach((view) => {
    const orders = view.get(K.field_orders);
    let settings = view.get(K.field_settings);

    if (initializeLayout && orders instanceof Y.Array) {
      const current = orders.toArray();
      const wanted = new Set(Object.values(ids));
      const next = [
        { id: ids.product },
        { id: ids.quantity },
        { id: ids.unitPrice },
        ...current.filter((item) => !wanted.has(item.id)),
      ];

      orders.delete(0, orders.length);
      orders.insert(0, next);
    }

    if (initializeLayout && primaryId && !(settings instanceof Y.Map)) {
      settings = new Y.Map() as YDatabaseFieldSettings;
      view.set(K.field_settings, settings);
    }

    if (initializeLayout && primaryId && settings instanceof Y.Map) {
      let setting = settings.get(primaryId) as YDatabaseFieldSetting | undefined;

      if (!setting) {
        setting = new Y.Map() as YDatabaseFieldSetting;
        settings.set(primaryId, setting);
      }

      setting.set(K.visibility, FieldVisibility.AlwaysHidden);
    }
  });
}
