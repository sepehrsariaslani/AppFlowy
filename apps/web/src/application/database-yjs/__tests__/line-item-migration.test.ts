import * as Y from 'yjs';

import { type YDatabaseCell, YjsDatabaseKey as K } from '@/application/types';

import { FieldType } from '../database.type';
import { isCompleteLineItemSelection, matchesLineItemMigration, normalizeLineItemMigration, readLineItemMigrationProducts } from '../line-item-migration';

it('rejects unreadable or converted cells before migration', () => {
  const doc = new Y.Doc();
  const cell = new Y.Map() as YDatabaseCell;

  doc.getMap('root').set('cell', cell);
  cell.set(K.field_type, FieldType.Relation);
  cell.set(K.data, ['p1', 'p2']);
  expect(readLineItemMigrationProducts(cell)).toEqual(['p1', 'p2']);
  cell.set(K.data, '["p1"');
  expect(() => readLineItemMigrationProducts(cell)).toThrow();
  cell.set(K.data, ['p1', 42]);
  expect(() => readLineItemMigrationProducts(cell)).toThrow();
  cell.set(K.data, ['p1']);
  cell.set(K.field_type, FieldType.Media);
  expect(() => readLineItemMigrationProducts(cell)).toThrow();
  doc.destroy();
});

it('compares reviewed membership independently of row and product ordering', () => {
  const rows = [
    { ownerId: 'b', productIds: ['p2', 'p1', 'p1'] },
    { ownerId: 'a', productIds: ['p3'] },
    { ownerId: 'empty', productIds: [] },
  ];

  expect(normalizeLineItemMigration(rows)).toEqual([
    { ownerId: 'a', productIds: ['p3'] },
    { ownerId: 'b', productIds: ['p1', 'p2'] },
  ]);
  expect(matchesLineItemMigration(rows, [
    { ownerId: 'a', productIds: ['p3'] }, { ownerId: 'b', productIds: ['p1', 'p2'] },
  ])).toBe(true);
  expect(matchesLineItemMigration(rows, [{ ownerId: 'a', productIds: ['p4'] }])).toBe(false);
});

it('keeps the original relation until all reviewed invoices are selected', () => {
  const rows = [{ ownerId: 'a', productIds: ['p1'] }, { ownerId: 'b', productIds: ['p2'] }];

  expect(isCompleteLineItemSelection(rows, new Set(['a']))).toBe(false);
  expect(isCompleteLineItemSelection(rows, new Set(['a', 'b']))).toBe(true);
});
