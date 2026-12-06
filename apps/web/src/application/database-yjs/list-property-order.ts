import * as Y from 'yjs';

import { DatabaseViewLayout, YjsDatabaseKey } from '@/application/types';
import type { YDatabase, YDatabaseView } from '@/application/types';

export function moveListProperty(
  view: YDatabaseView | undefined,
  database: YDatabase,
  id: string,
  direction: -1 | 1
): boolean {
  if (!view || Number(view.get(YjsDatabaseKey.layout)) !== DatabaseViewLayout.List ||
      (direction !== -1 && direction !== 1)) return false;
  const orders = view.get(YjsDatabaseKey.field_orders);
  const fields = database.get(YjsDatabaseKey.fields);

  if (!(orders instanceof Y.Array) || !(fields instanceof Y.Map)) return false;
  const items = orders.toArray();
  const index = items.findIndex((entry) => entry?.id === id);
  const neighbor = index + direction;

  if (index < 0 || neighbor < 0 || neighbor >= items.length) return false;
  const other = items[neighbor]?.id;
  const source = fields.get(id);
  const adjacent = typeof other === 'string' ? fields.get(other) : undefined;

  if (!(source instanceof Y.Map) || !(adjacent instanceof Y.Map) || id === other ||
      source.get(YjsDatabaseKey.is_primary) === true ||
      adjacent.get(YjsDatabaseKey.is_primary) === true ||
      items.filter((entry) => entry?.id === id || entry?.id === other).length !== 2) return false;

  // Move just this entry; do not rewrite field metadata or replace the array.
  orders.delete(index, 1);
  orders.insert(neighbor, [items[index]]);
  return true;
}
