import * as Y from 'yjs';

import type { YDatabase } from '@/application/types';

import {
  readInvalidPendingSubtableCreationKeys,
  readPendingSubtableCreations,
  removeInvalidPendingSubtableCreation,
  removePendingSubtableCreation,
  writePendingSubtableCreation,
} from '../pending-subtable-creation';

it('retains separate recovery identities across Yjs reloads and removes only the selected entry', () => {
  const doc = new Y.Doc();
  const database = new Y.Map() as YDatabase;

  doc.getMap('root').set('database', database);
  const first = { version: 1 as const, requestViewId: 'request-a', parentViewId: 'folder', mode: 'new' as const,
    name: 'سفارش', productDatabaseId: '', productFieldId: '' };
  const second = { ...first, requestViewId: 'request-b', destinationDatabaseId: 'child-db', destinationViewId: 'child-view' };

  writePendingSubtableCreation(database, first);
  writePendingSubtableCreation(database, second);
  const restored = new Y.Doc();

  Y.applyUpdate(restored, Y.encodeStateAsUpdate(doc));
  const reloadedDatabase = restored.getMap('root').get('database') as YDatabase;

  expect(readPendingSubtableCreations(reloadedDatabase)).toEqual([first, second]);
  removePendingSubtableCreation(reloadedDatabase, first.requestViewId);
  expect(readPendingSubtableCreations(reloadedDatabase)).toEqual([second]);
});

it('does not trust malformed or partially confirmed recovery metadata', () => {
  const doc = new Y.Doc();
  const database = new Y.Map() as YDatabase;

  doc.getMap('root').set('database', database);
  const metadata = database as Y.Map<unknown>;

  metadata.set('hambaftPendingSubtableCreationV1:request-a', '{');
  metadata.set('hambaftPendingSubtableCreationV1:request-b', JSON.stringify({
    version: 1, requestViewId: 'request-b', parentViewId: 'folder', mode: 'new', name: 'Table',
    productDatabaseId: '', productFieldId: '', destinationDatabaseId: 'child-db',
  }));
  expect(readPendingSubtableCreations(database)).toEqual([]);
  expect(readInvalidPendingSubtableCreationKeys(database)).toEqual([
    'hambaftPendingSubtableCreationV1:request-a', 'hambaftPendingSubtableCreationV1:request-b',
  ]);
  writePendingSubtableCreation(database, {
    version: 1, requestViewId: 'request-a', parentViewId: 'folder', mode: 'new', name: 'Table',
    productDatabaseId: '', productFieldId: '',
  });
  expect(removeInvalidPendingSubtableCreation(database, 'hambaftPendingSubtableCreationV1:request-a')).toBe(false);
  expect(removeInvalidPendingSubtableCreation(database, 'hambaftPendingSubtableCreationV1:request-b')).toBe(true);
  expect(readPendingSubtableCreations(database)).toHaveLength(1);
});
