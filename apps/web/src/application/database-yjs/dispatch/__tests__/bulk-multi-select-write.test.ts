import { FieldType } from '@/application/database-yjs/database.type';
import { writeCellToRow } from '@/application/database-yjs/dispatch/cell';
import { YjsDatabaseKey, YjsEditorKey } from '@/application/types';
import type { YDatabaseCells, YDatabaseRow } from '@/application/types';

import { createRowDoc } from '../../__tests__/test-helpers';

jest.mock('@/utils/runtime-config', () => ({
  getConfigValue: (_key: string, fallback: string) => fallback,
}));

const FIELD = 'labels';
const ROW = 'row-1';

function setup(data?: string, storedType = FieldType.MultiSelect) {
  const rowDoc = createRowDoc(ROW, 'db', data === undefined ? {} : { [FIELD]: { fieldType: storedType, data } });
  const row = rowDoc.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database_row) as YDatabaseRow;
  const cells = row.get(YjsDatabaseKey.cells) as YDatabaseCells;

  return { rowDoc, row, cells };
}

function patch(target: ReturnType<typeof setup>, data: string, mode: 'add' | 'remove', shouldWrite?: () => boolean) {
  return writeCellToRow({
    ...target, fieldId: FIELD, fieldType: FieldType.MultiSelect, rowId: ROW,
    data, historyOptions: { multiSelectPatch: mode, shouldWrite },
  });
}

it('merges into the value present at write time while preserving unrelated and unknown option IDs', () => {
  const target = setup('draft');
  const cell = target.cells.get(FIELD)!;

  cell.set(YjsDatabaseKey.data, 'remote,unknown');
  expect(patch(target, 'remote,new', 'add')).toBe('written');
  expect(cell.get(YjsDatabaseKey.data)).toBe('remote,unknown,new');
  expect(patch(target, 'remote', 'remove')).toBe('written');
  expect(cell.get(YjsDatabaseKey.data)).toBe('unknown,new');

  const before = target.row.toJSON();
  expect(patch(target, 'remote', 'remove')).toBe('noop');
  expect(patch(target, 'new', 'add')).toBe('noop');
  expect(target.row.toJSON()).toEqual(before);
  target.rowDoc.destroy();
});

it('does not create a missing cell for removal or overwrite the storage of a different field type', () => {
  const fresh = setup();
  expect(patch(fresh, 'old', 'remove')).toBe('noop');
  expect(fresh.cells.has(FIELD)).toBe(false);
  expect(patch(fresh, 'new', 'add')).toBe('written');
  expect(fresh.cells.get(FIELD)?.get(YjsDatabaseKey.data)).toBe('new');

  const converted = setup('keep text', FieldType.RichText);
  expect(patch(converted, 'new', 'add')).toBe('cancelled');
  expect(converted.cells.get(FIELD)?.get(YjsDatabaseKey.data)).toBe('keep text');
  fresh.rowDoc.destroy();
  converted.rowDoc.destroy();
});

it('rejects invalid IDs and respects the caller guard before merging', () => {
  const target = setup('keep');
  const before = target.row.toJSON();

  expect(patch(target, 'new', 'add', () => false)).toBe('cancelled');
  expect(patch(target, 'new,,other', 'add')).toBe('cancelled');
  expect(target.row.toJSON()).toEqual(before);
  target.rowDoc.destroy();
});
