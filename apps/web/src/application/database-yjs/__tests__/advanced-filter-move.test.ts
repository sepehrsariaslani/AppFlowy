import * as Y from 'yjs';

import { moveAdvancedFilter, readAdvancedFilterStructure } from '@/application/database-yjs/advanced-filter-move';
import { FilterType } from '@/application/database-yjs/database.type';
import { YjsDatabaseKey, type YDatabaseFilter, type YDatabaseFilters } from '@/application/types';

function entry(id: string, kind: FilterType, children?: Y.Map<unknown>[]) {
  const node = new Y.Map<unknown>();

  node.set(YjsDatabaseKey.id, id);
  node.set(YjsDatabaseKey.filter_type, kind);
  if (children) {
    const array = new Y.Array<unknown>();

    array.push(children);
    node.set(YjsDatabaseKey.children, array);
  } else {
    node.set(YjsDatabaseKey.field_id, 'field-1');
    node.set(YjsDatabaseKey.rollup_meta, { valueType: 'kept', precision: 3 });
  }
  return node;
}

function fixture() {
  const doc = new Y.Doc();
  const filters = doc.getArray('filters') as YDatabaseFilters;
  const left = entry('left', FilterType.Or, [entry('a', FilterType.Data), entry('b', FilterType.Data)]);
  const right = entry('right', FilterType.And, [entry('c', FilterType.Data)]);
  const root = entry('root', FilterType.And, [left, right]);

  filters.push([root as unknown as YDatabaseFilter]);
  return { doc, filters, left, right };
}

function children(filters: YDatabaseFilters, parentId: string) {
  return readAdvancedFilterStructure(filters)?.filter((node) => node.parentId === parentId).map(({ id }) => id);
}

describe('moving native-shaped advanced conditions on the web', () => {
  it('moves within a group both ways and emits one Yjs transaction per action', () => {
    const { doc, filters } = fixture();
    const observe = jest.fn();

    filters.observeDeep(observe);
    expect(moveAdvancedFilter(filters, { sourceId: 'a', expectedParentId: 'left', expectedIndex: 0,
      targetParentId: 'left', targetIndex: 1, expectedTargetLength: 2 })).toBe(true);
    expect(children(filters, 'left')).toEqual(['b', 'a']);
    expect(observe).toHaveBeenCalledTimes(1);
    expect(moveAdvancedFilter(filters, { sourceId: 'a', expectedParentId: 'left', expectedIndex: 1,
      targetParentId: 'left', targetIndex: 0, expectedTargetLength: 2 })).toBe(true);
    expect(children(filters, 'left')).toEqual(['a', 'b']);
    expect(observe).toHaveBeenCalledTimes(2);
    doc.destroy();
  });

  it('moves rules and groups across parents without losing identifiers or metadata', () => {
    const { doc, filters, right } = fixture();

    expect(moveAdvancedFilter(filters, { sourceId: 'a', expectedParentId: 'left', expectedIndex: 0,
      targetParentId: 'right', targetIndex: 1, expectedTargetLength: 1 })).toBe(true);
    expect(children(filters, 'left')).toEqual(['b']);
    expect(children(filters, 'right')).toEqual(['c', 'a']);
    expect((right.get(YjsDatabaseKey.children) as Y.Array<Y.Map<unknown>>).get(1).get(YjsDatabaseKey.rollup_meta))
      .toEqual({ valueType: 'kept', precision: 3 });

    expect(moveAdvancedFilter(filters, { sourceId: 'left', expectedParentId: 'root', expectedIndex: 0,
      targetParentId: 'right', targetIndex: 2, expectedTargetLength: 2 })).toBe(true);
    expect(children(filters, 'root')).toEqual(['right']);
    expect(children(filters, 'right')).toEqual(['c', 'a', 'left']);
    expect(children(filters, 'left')).toEqual(['b']);

    const fresh = new Y.Doc();

    Y.applyUpdate(fresh, Y.encodeStateAsUpdate(doc));
    expect(children(fresh.getArray('filters') as YDatabaseFilters, 'right')).toEqual(['c', 'a', 'left']);
    fresh.destroy();
    doc.destroy();
  });

  it('rejects stale requests and group cycles without mutation', () => {
    const { doc, filters } = fixture();
    const before = filters.toJSON();

    expect(moveAdvancedFilter(filters, { sourceId: 'left', expectedParentId: 'root', expectedIndex: 0,
      targetParentId: 'left', targetIndex: 0, expectedTargetLength: 2 })).toBe(false);
    expect(moveAdvancedFilter(filters, { sourceId: 'a', expectedParentId: 'left', expectedIndex: 1,
      targetParentId: 'right', targetIndex: 1, expectedTargetLength: 1 })).toBe(false);
    expect(moveAdvancedFilter(filters, { sourceId: 'a', expectedParentId: 'left', expectedIndex: 0,
      targetParentId: 'right', targetIndex: 1, expectedTargetLength: 2 })).toBe(false);
    expect(filters.toJSON()).toEqual(before);
    doc.destroy();
  });
});
