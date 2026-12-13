import { render, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';

import { AccessLevel, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

import RowRelatedSubtables from '../RowRelatedSubtables';

const mockContext: Record<string, unknown> = {};
const mockField = { get: () => 'کالا' };
const mockTranslate = (key: string) => key;
let mockLineItems = false;
let mockCell: { data: Y.Array<string> };
const mockDatabase = jest.fn((props: { rowIdScope: { rowIds: string[] }; readOnly: boolean }) => (
  <div data-testid='native-database' data-scope={JSON.stringify(props.rowIdScope.rowIds)} data-readonly={String(props.readOnly)} />
));

jest.mock('@/application/database-yjs', () => ({
  useDatabaseContext: () => mockContext,
  useDatabaseSelector: () => '["relation"]',
  useFieldSelector: () => ({ field: mockField }),
  useCellSelector: () => mockCell,
}));
jest.mock('@/application/database-yjs/related-subtables', () => ({
  getRelatedSubtableSnapshot: jest.fn(),
  isRelatedSubtableLineItems: () => mockLineItems,
  readRelatedSubtable: () => 'target-database',
  readRelatedSubtableFields: () => [],
  readRelatedSubtableValue: () => '',
  relatedSubtableValueKey: () => 'local-value',
  writeRelatedSubtableField: jest.fn(),
  filterRelatedSubtableIds: (ids: string[], selected?: string[]) => ids.filter((id) => !selected || selected.includes(id)),
}));
jest.mock('@/application/database-yjs/dispatch/relation', () => ({ useUpdateRelationCell: () => jest.fn() }));
jest.mock('@/application/database-yjs/fields/relation/parse', () => ({ parseRelationTypeOption: () => ({ is_two_way: false }) }));
jest.mock('@/components/database', () => ({ Database: (props: unknown) => mockDatabase(props as never) }));
jest.mock('@/components/database/components/cell/relation/RelationCellMenu', () => () => null);
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockTranslate }) }));

it('renders the shared database scoped to the related rows without an accordion', async () => {
  mockLineItems = false;
  const target = new Y.Doc();
  const database = new Y.Map();

  database.set(K.id, 'target-database');
  target.getMap(E.data_section).set(E.database, database);
  const source = new Y.Doc();
  const relation = source.getArray<string>('relation');

  relation.push(['one', 'two']);
  mockCell = { data: relation };
  Object.assign(mockContext, {
    workspaceId: 'workspace', canWrite: true, readOnly: false,
    getViewIdFromDatabaseId: jest.fn().mockResolvedValue('target-view'),
    loadView: jest.fn().mockResolvedValue(target),
    loadViewMeta: jest.fn().mockResolvedValue({ view_id: 'target-view', workspace_id: 'workspace', access_level: AccessLevel.ReadAndWrite }),
  });

  const { container, unmount } = render(<RowRelatedSubtables rowId='parent' />);
  const native = await screen.findByTestId('native-database');

  await waitFor(() => expect(native.getAttribute('data-readonly')).toBe('false'));
  expect(JSON.parse(native.getAttribute('data-scope') || '[]')).toEqual(['one', 'two']);
  expect(container.querySelector('details')).toBeNull();
  unmount();
  source.destroy();
  target.destroy();
});

it('uses a compact child grid and avoids re-linking existing rows for line items', async () => {
  mockLineItems = true;
  const target = new Y.Doc();
  const database = new Y.Map();

  database.set(K.id, 'target-database');
  target.getMap(E.data_section).set(E.database, database);
  const source = new Y.Doc();
  const relation = source.getArray<string>('relation');

  relation.push(['one']);
  mockCell = { data: relation };
  Object.assign(mockContext, {
    workspaceId: 'workspace', canWrite: true, readOnly: false,
    getViewIdFromDatabaseId: jest.fn().mockResolvedValue('target-view'),
    loadView: jest.fn().mockResolvedValue(target),
    loadViewMeta: jest.fn().mockResolvedValue({ view_id: 'target-view', workspace_id: 'workspace', access_level: AccessLevel.ReadAndWrite }),
  });

  const { unmount } = render(<RowRelatedSubtables rowId='parent' />);

  await screen.findByTestId('native-database');
  expect(screen.queryByRole('button', { name: 'relatedSubtables.addRow' })).toBeNull();
  expect(mockDatabase).toHaveBeenCalledWith(expect.objectContaining({
    compactSubtable: true,
    readOnly: false,
    onRowCreated: expect.any(Function),
  }));
  unmount();
  source.destroy();
  target.destroy();
  mockLineItems = false;
});
