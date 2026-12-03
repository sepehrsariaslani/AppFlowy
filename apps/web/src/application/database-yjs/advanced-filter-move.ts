import * as Y from 'yjs';

import { FilterType } from '@/application/database-yjs/database.type';
import { YjsDatabaseKey, type YDatabaseFilter, type YDatabaseFilters } from '@/application/types';

const DEPTH_LIMIT = 32;

type GroupOperator = FilterType.And | FilterType.Or;
export type FilterMoveEntry = {
  id: string;
  parentId: string | null;
  index: number;
  depth: number;
  height: number;
  kind: GroupOperator | FilterType.Data;
  fieldId?: string;
};

type IndexedEntry = FilterMoveEntry & { node: YDatabaseFilter; siblings: YDatabaseFilters; children?: YDatabaseFilters };

function indexAdvancedTree(filters: YDatabaseFilters) {
  // A single first group is the advanced-mode root. Preserve legacy/mixed
  // top-level filters rather than converting or hiding them while moving.
  if (filters.length !== 1) return null;
  const entries = new Map<string, IndexedEntry>();
  const visit = (
    siblings: YDatabaseFilters,
    index: number,
    parentId: string | null,
    depth: number
  ): number | null => {
    if (depth > DEPTH_LIMIT) return null;
    const node = siblings.get(index);

    if (!(node instanceof Y.Map)) return null;
    const id = node.get(YjsDatabaseKey.id);
    const rawKind = node.get(YjsDatabaseKey.filter_type);
    const kind = typeof rawKind === 'number' || typeof rawKind === 'bigint' ? Number(rawKind) : NaN;

    if (
      typeof id !== 'string' || !id || entries.has(id) ||
      (kind !== FilterType.And && kind !== FilterType.Or && kind !== FilterType.Data)
    ) return null;
    const rawChildren = node.get(YjsDatabaseKey.children);
    const group = kind === FilterType.And || kind === FilterType.Or;
    const fieldId = node.get(YjsDatabaseKey.field_id);

    if ((group && !(rawChildren instanceof Y.Array)) || (!group && (rawChildren != null || typeof fieldId !== 'string' || !fieldId))) {
      return null;
    }
    const children = group ? rawChildren as YDatabaseFilters : undefined;
    const entry: IndexedEntry = { id, index, parentId, depth, kind, height: 1, node, siblings, children,
      fieldId: typeof fieldId === 'string' ? fieldId : undefined,
    };

    entries.set(id, entry);
    if (children) {
      for (let child = 0; child < children.length; child += 1) {
        const height = visit(children, child, id, depth + 1);

        if (height === null) return null;
        entry.height = Math.max(entry.height, height + 1);
      }
    }
    return entry.height;
  };

  if (visit(filters, 0, null, 1) === null || !entries.values().next().value?.children) return null;
  return entries;
}

export function readAdvancedFilterStructure(filters: YDatabaseFilters): FilterMoveEntry[] | null {
  const indexed = indexAdvancedTree(filters);

  if (!indexed) return null;
  return Array.from(indexed.values(), ({ id, parentId, index, depth, height, kind, fieldId }) => (
    { id, parentId, index, depth, height, kind, fieldId }
  ));
}

export function canMoveAdvancedFilter(
  entries: ReadonlyMap<string, FilterMoveEntry>, source: FilterMoveEntry, parent: FilterMoveEntry
): boolean {
  if (
    source.parentId === null || parent.kind === FilterType.Data || parent.depth + source.height > DEPTH_LIMIT
  ) return false;
  let cursor: FilterMoveEntry | undefined = parent;

  while (cursor) {
    if (cursor.id === source.id) return false;
    cursor = cursor.parentId === null ? undefined : entries.get(cursor.parentId);
  }
  return true;
}

export type FilterMoveRequest = {
  sourceId: string;
  expectedParentId: string;
  expectedIndex: number;
  targetParentId: string;
  targetIndex: number;
  expectedTargetLength: number;
};

export function moveAdvancedFilter(filters: YDatabaseFilters, request: FilterMoveRequest): boolean {
  const entries = indexAdvancedTree(filters);
  const source = entries?.get(request.sourceId);
  const target = entries?.get(request.targetParentId);

  if (
    !entries || !source || !target?.children || !canMoveAdvancedFilter(entries, source, target) ||
    source.parentId !== request.expectedParentId || source.index !== request.expectedIndex ||
    target.children.length !== request.expectedTargetLength
  ) return false;
  const destination = target.children;
  const same = source.siblings === destination;
  const position = request.targetIndex;
  const last = destination.length - (same ? 1 : 0);

  if (!Number.isInteger(position) || position < 0 || position > last || (same && source.index === position)) {
    return false;
  }

  // Yjs integrated shared types cannot be removed and reinserted. Clone the
  // whole node (not a draft projection) to keep IDs, native types and metadata.
  const copy = source.node.clone() as YDatabaseFilter;
  const insertAt = same && position > source.index ? position + 1 : position;
  const removeAt = same && position <= source.index ? source.index + 1 : source.index;
  const doc = filters.doc;

  if (!doc) return false;
  // Insert first so an encoding failure cannot delete the user's source rule.
  doc.transact(() => {
    destination.insert(insertAt, [copy]);
    source.siblings.delete(removeAt, 1);
  });
  return true;
}
