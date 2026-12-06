import { FieldType, getPrimaryFieldId } from '@/application/database-yjs';
import type { YDatabase, YDatabaseField } from '@/application/types';
import { YjsDatabaseKey as K } from '@/application/types';

const DISPLAYABLE = new Set<FieldType>([
  FieldType.RichText, FieldType.Number, FieldType.Checkbox, FieldType.DateTime, FieldType.SingleSelect, FieldType.MultiSelect,
]);

export function getRelatedSubtableColumns(database: YDatabase): Array<{id: string; name: string; field: YDatabaseField}> {
  const primary = getPrimaryFieldId(database);
  const fields = database.get(K.fields);
  if (!fields || !primary) return [];
  const columns = [...fields.keys()].filter((id) => id !== primary);
  return [primary, ...columns].flatMap((id) => {
    const field = fields.get(id);
    return field && (id === primary || DISPLAYABLE.has(Number(field.get(K.type)))) ?
      [{id, name: field.get(K.name), field}] : [];
  }).slice(0, 5);
}
