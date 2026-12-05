import * as Y from 'yjs';

import { FieldType } from '@/application/database-yjs/database.type';
import { getRelationRowIdsFromCell } from '@/application/database-yjs/relation/cell';
import { YjsDatabaseKey, type YDatabaseCell } from '@/application/types';

function makeCell(data: unknown) {
  const doc = new Y.Doc();
  const cell = doc.getMap('cell') as YDatabaseCell;

  cell.set(YjsDatabaseKey.field_type, FieldType.Relation);
  cell.set(YjsDatabaseKey.data, data);

  return { doc, cell };
}

describe('Relation membership used by Count all', () => {
  it.each([
    ['legacy CSV', 'row-a, row-b, row-a,, ', ['row-a', 'row-b']],
    ['legacy JSON', '["row-a",null,7,{"id":"ghost"},"row-b","row-a"]', ['row-a', 'row-b']],
    ['legacy plain array', ['row-a', false, ' ', 'row-b', ' row-a '], ['row-a', 'row-b']],
    ['truncated JSON', '["row-a", "row-b"', []],
    ['empty relationship', [], []],
  ] as Array<[string, unknown, string[]]>)('decodes %s without phantom links', (_label, payload, expected) => {
    const { doc, cell } = makeCell(payload);

    expect(getRelationRowIdsFromCell(cell)).toEqual(expected);
    doc.destroy();
  });

  it('keeps one real link after unlink and reload from persisted Yjs state', () => {
    const data = new Y.Array<unknown>();
    const { doc, cell } = makeCell(data);

    data.push(['row-a', null, 'row-b', 'row-a', { id: 'ghost' }]);
    expect(getRelationRowIdsFromCell(cell)).toEqual(['row-a', 'row-b']);
    data.delete(2);
    expect(getRelationRowIdsFromCell(cell)).toEqual(['row-a']);

    const reopened = new Y.Doc();

    Y.applyUpdate(reopened, Y.encodeStateAsUpdate(doc));
    expect(getRelationRowIdsFromCell(reopened.getMap('cell') as YDatabaseCell)).toEqual(['row-a']);
    reopened.destroy();
    doc.destroy();
  });
});
