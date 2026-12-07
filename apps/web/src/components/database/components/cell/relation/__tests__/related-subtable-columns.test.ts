import * as Y from 'yjs';

import { FieldType, FieldVisibility } from '@/application/database-yjs';
import type { YDatabase, YDatabaseField, YDatabaseView } from '@/application/types';
import { DatabaseViewLayout, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';
import { getRelatedSubtableColumns } from '@/components/database/components/cell/relation/related-subtable-columns';

describe('related subtable columns', () => {
  it('includes relation and computed properties from the selected visible grid view', () => {
    const database = new Y.Map() as YDatabase;
    const fields = new Y.Map<string, YDatabaseField>();
    const primary = new Y.Map() as YDatabaseField;
    primary.set(K.id, 'title');
    primary.set(K.name, 'Line item');
    primary.set(K.type, FieldType.RichText);
    primary.set(K.is_primary, true);
    fields.set('title', primary);

    for (const [id, type] of [
      ['product', FieldType.Relation],
      ['line-total', FieldType.Formula],
      ['catalog-total', FieldType.Rollup],
      ['hidden', FieldType.Number],
    ] as const) {
      const field = new Y.Map() as YDatabaseField;
      field.set(K.id, id);
      field.set(K.name, id);
      field.set(K.type, type);
      fields.set(id, field);
    }

    const view = new Y.Map() as YDatabaseView;
    view.set(K.layout, DatabaseViewLayout.Grid);
    view.set(K.is_inline, false);
    const fieldOrders = new Y.Array<{ id: string }>();
    fieldOrders.push([{ id: 'title' }, { id: 'product' }, { id: 'line-total' }, { id: 'catalog-total' }, { id: 'hidden' }]);
    view.set(K.field_orders, fieldOrders);
    const settings = new Y.Map();
    const hiddenSettings = new Y.Map();
    hiddenSettings.set(K.visibility, FieldVisibility.AlwaysHidden);
    settings.set('hidden', hiddenSettings);
    view.set(K.field_settings, settings);
    const views = new Y.Map();
    views.set('view', view);

    database.set(K.id, 'database');
    database.set(K.fields, fields);
    database.set(K.views, views);
    const doc = new Y.Doc();
    doc.getMap(E.data_section).set(E.database, database);

    const columns = getRelatedSubtableColumns(database, 'view');

    expect(columns.map(({ id }) => id)).toEqual(['title', 'product', 'line-total', 'catalog-total']);
  });
});
