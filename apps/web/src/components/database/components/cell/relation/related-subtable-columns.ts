import { FieldType, FieldVisibility, getPrimaryFieldId } from '@/application/database-yjs';
import type { YDatabase, YDatabaseField } from '@/application/types';
import { DatabaseViewLayout, YjsDatabaseKey as K } from '@/application/types';

const DISPLAYABLE = new Set<FieldType>([
  FieldType.RichText,
  FieldType.Number,
  FieldType.Checkbox,
  FieldType.DateTime,
  FieldType.URL,
  FieldType.SingleSelect,
  FieldType.MultiSelect,
  FieldType.Relation,
  FieldType.Formula,
  FieldType.Rollup,
]);

export function getRelatedSubtableColumns(database: YDatabase, targetViewId: string | null, selectedIds?: readonly string[]): Array<{id: string; name: string; field: YDatabaseField}> {
  const primary = getPrimaryFieldId(database);
  const fields = database.get(K.fields);

  if (!fields || !primary) return [];
  const views = database.get(K.views);
  const named = targetViewId ? views?.get(targetViewId) : undefined;
  const visibleGrids = Array.from(views?.values() ?? []).filter((view) =>
    !view.get(K.is_inline) && Number(view.get(K.layout)) === DatabaseViewLayout.Grid);
  // A folder container is not itself a view. With several possible views,
  // do not guess a projection that may include intentionally hidden fields.
  const source = named && !named.get(K.is_inline) ? named : visibleGrids.length === 1 ? visibleGrids[0] : undefined;
  const settings = source?.get(K.field_settings);
  const fieldOrders = source?.get(K.field_orders)?.toArray() as Array<{ id: string }> | undefined;
  const columns = [...new Set<string>((fieldOrders ?? []).map(({ id }) => id))]
    .filter((id) => id !== primary && Number(settings?.get(id)?.get(K.visibility)) !== FieldVisibility.AlwaysHidden);

  const ordered = selectedIds ? [...new Set([primary, ...selectedIds.filter((id) => columns.includes(id))])] : [primary, ...columns];

  return ordered.flatMap((id) => {
    const field = fields.get(id);

    return field && (id === primary || DISPLAYABLE.has(Number(field.get(K.type)))) ?
      [{id, name: field.get(K.name), field}] : [];
  }).slice(0, selectedIds ? 20 : 5);
}
