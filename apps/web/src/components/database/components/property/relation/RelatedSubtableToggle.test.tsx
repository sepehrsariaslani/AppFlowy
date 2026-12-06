import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';

import { parseRelationTypeOption } from '@/application/database-yjs/fields/relation/parse';
import { createRelationField } from '@/application/database-yjs/fields/relation/utils';
import { markRelatedSubtable, readRelatedSubtable } from '@/application/database-yjs/related-subtables';
import { AccessLevel, type YDatabase, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';
import { DropdownMenu, DropdownMenuContent } from '@/components/ui/dropdown-menu';

import RelatedSubtableToggle from './RelatedSubtableToggle';

let mockContext: Record<string, unknown>;
let mockDatabase: YDatabase;
jest.mock('@/utils/runtime-config', () => ({ getConfigValue: (_key: string, fallback: string) => fallback }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/application/database-yjs', () => ({
  ...jest.requireActual('@/application/database-yjs'),
  useDatabase: () => mockDatabase,
  useDatabaseContext: () => mockContext,
  useFieldSelector: (id: string) => ({ field: mockDatabase.get(K.fields).get(id) }),
}));

function setup({ enabled = false, locked = false, canWrite = true } = {}) {
  const doc = new Y.Doc();
  const database = new Y.Map() as YDatabase;
  const fields = new Y.Map();
  const field = createRelationField('costs', { database_id: 'costs-db', name: 'Costs', is_two_way: true, reciprocal_field_id: 'parent' });
  doc.getMap(E.data_section).set(E.database, database);
  database.set(K.fields, fields);
  fields.set('costs', field);
  if (enabled) markRelatedSubtable(field, 'costs-db');
  const schema = parseRelationTypeOption(field);
  const cells = doc.getMap('row-test');
  const links = new Y.Array<string>();
  cells.set('costs', links);
  links.push(['invoice']);
  mockContext = {
    databaseDoc: doc, workspaceId: 'ws', activeViewId: 'grid', databasePageId: 'projects', canWrite,
    loadViewMeta: jest.fn(async () => ({ view_id: 'projects', is_locked: locked, access_level: AccessLevel.ReadAndWrite })),
  };
  mockDatabase = database;
  render(<DropdownMenu open><DropdownMenuContent><RelatedSubtableToggle fieldId='costs' /></DropdownMenuContent></DropdownMenu>);
  return { field, schema, links };
}

it.each([false, true])('changes only presentation of an existing Relation (%s)', async (enabled) => {
  const f = setup({ enabled });
  const item = screen.getByRole('menuitemcheckbox', { name: 'relatedSubtables.showRelation' });
  expect(item.getAttribute('aria-checked')).toBe(String(enabled));
  fireEvent.click(item);
  await waitFor(() => expect(readRelatedSubtable(f.field)).toBe(enabled ? undefined : 'costs-db'));
  expect(parseRelationTypeOption(f.field)).toEqual(f.schema);
  expect(f.links.toArray()).toEqual(['invoice']);
});

it('does not modify the field in a locked database', async () => {
  const f = setup({ locked: true });
  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'relatedSubtables.showRelation' }));
  expect((await screen.findByRole('alert')).textContent).toBe('relatedSubtables.setupFailed');
  expect(readRelatedSubtable(f.field)).toBeUndefined();
  expect(f.links.toArray()).toEqual(['invoice']);
});
