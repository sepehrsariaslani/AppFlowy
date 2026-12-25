import { act, render, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';

import { AccessLevel, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

import RowRelatedSubtables from '../RowRelatedSubtables';

const mockContext: Record<string, unknown> = {};
const mockField = { get: () => 'کالا' };
const mockTranslate = (key: string) => key;
const mockUpdateRelationCell = jest.fn();
let mockLineItems = false;
let mockRelationOption: { is_two_way: boolean; reciprocal_field_id?: string } = { is_two_way: false };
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
  isRelatedSubtableIndependent: () => mockLineItems,
  readRelatedSubtable: () => 'target-database',
  readRelatedSubtableFields: () => [],
  readRelatedSubtableValue: () => '',
  relatedSubtableValueKey: () => 'local-value',
  writeRelatedSubtableField: jest.fn(),
  filterRelatedSubtableIds: (ids: string[], selected?: string[]) => ids.filter((id) => !selected || selected.includes(id)),
}));
jest.mock('@/application/database-yjs/dispatch/relation', () => ({
  useUpdateRelationCell: () => mockUpdateRelationCell,
  getRelationRowIdsFromCell: (cell?: { get: (key: string) => unknown }) => {
    const data = cell?.get('data') as { toArray?: () => string[] } | undefined;

    return data?.toArray?.() ?? [];
  },
}));
jest.mock('@/application/database-yjs/relation/useRelatedSubtableRowActions', () => ({
  useRelatedSubtableRowActions: () => ({ mode: mockLineItems ? 'owned' : 'linked', validate: jest.fn(), unlink: jest.fn() }),
}));
jest.mock('@/application/database-yjs/fields/relation/parse', () => ({ parseRelationTypeOption: () => mockRelationOption }));
jest.mock('@/components/database', () => ({ Database: (props: unknown) => mockDatabase(props as never) }));
jest.mock('@/components/database/components/cell/relation/RelationCellMenu', () => () => null);
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockTranslate }) }));

beforeEach(() => {
  mockDatabase.mockClear();
  mockUpdateRelationCell.mockReset();
  mockLineItems = false;
  mockRelationOption = { is_two_way: false };
  Object.keys(mockContext).forEach((key) => delete mockContext[key]);
});

it('passes the owning invoice and reciprocal field to new independent rows', async () => {
  mockLineItems = true;
  mockRelationOption = { is_two_way: true, reciprocal_field_id: 'invoice-field' };
  const target = new Y.Doc();
  const targetDatabase = new Y.Map();

  targetDatabase.set(K.id, 'target-database');
  target.getMap(E.data_section).set(E.database, targetDatabase);
  const source = new Y.Doc();
  const sourceDatabase = new Y.Map();

  sourceDatabase.set(K.id, 'invoices');
  source.getMap(E.data_section).set(E.database, sourceDatabase);
  mockCell = { data: source.getArray<string>('relation') };
  Object.assign(mockContext, {
    databaseDoc: source, workspaceId: 'workspace', canWrite: true, readOnly: false,
    getViewIdFromDatabaseId: jest.fn().mockResolvedValue('target-view'),
    loadView: jest.fn().mockResolvedValue(target),
    loadViewMeta: jest.fn().mockResolvedValue({ view_id: 'target-view', workspace_id: 'workspace', access_level: AccessLevel.ReadAndWrite }),
  });

  const { unmount } = render(<RowRelatedSubtables rowId='invoice-1' />);

  await waitFor(() => expect(mockDatabase).toHaveBeenCalledWith(expect.objectContaining({
    childRowOwner: {
      rowId: 'invoice-1', databaseId: 'invoices', relationFieldId: 'invoice-field', reciprocalFieldId: 'relation',
    },
  })));
  unmount();
  source.destroy();
  target.destroy();
});

it('keeps child row navigation in the host peek and scopes related rows', async () => {
  mockLineItems = false;
  const target = new Y.Doc();
  const database = new Y.Map();

  database.set(K.id, 'target-database');
  target.getMap(E.data_section).set(E.database, database);
  const source = new Y.Doc();
  const relation = source.getArray<string>('relation');
  const openRowInHostPeek = jest.fn();

  relation.push(['one', 'two']);
  mockCell = { data: relation };
  Object.assign(mockContext, {
    workspaceId: 'workspace', canWrite: true, readOnly: false,
    openRowInHostPeek,
    getViewIdFromDatabaseId: jest.fn().mockResolvedValue('target-view'),
    loadView: jest.fn().mockResolvedValue(target),
    loadViewMeta: jest.fn().mockResolvedValue({ view_id: 'target-view', workspace_id: 'workspace', access_level: AccessLevel.ReadAndWrite }),
  });

  const { container, unmount } = render(<RowRelatedSubtables rowId='parent' />);
  const native = await screen.findByTestId('native-database');

  await waitFor(() => expect(native.getAttribute('data-readonly')).toBe('false'));
  expect(JSON.parse(native.getAttribute('data-scope') || '[]')).toEqual(['one', 'two']);
  expect(mockDatabase).toHaveBeenCalledWith(expect.objectContaining({ openRowInHostPeek }));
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

it('links each newly created child row to its owning parent relation', async () => {
  mockLineItems = true;
  const target = new Y.Doc();
  const database = new Y.Map();

  database.set(K.id, 'target-database');
  target.getMap(E.data_section).set(E.database, database);
  const source = new Y.Doc();
  const relation = new Y.Array<string>();
  const ownerCell = new Y.Map<unknown>();
  const cells = new Y.Map<unknown>();
  const sourceRow = new Y.Map<unknown>();

  relation.insert(0, ['existing-row']);
  ownerCell.set(K.data, relation);
  cells.set('relation', ownerCell);
  sourceRow.set(K.cells, cells);
  source.getMap(E.data_section).set(E.database_row, sourceRow);
  mockCell = { data: relation };
  mockUpdateRelationCell.mockImplementation(async ({ insertedRowIds }: { insertedRowIds: string[] }) => {
    relation.push(insertedRowIds);
  });
  Object.assign(mockContext, {
    workspaceId: 'workspace', canWrite: true, readOnly: false, rowMap: { parent: source },
    getViewIdFromDatabaseId: jest.fn().mockResolvedValue('target-view'),
    loadView: jest.fn().mockResolvedValue(target),
    loadViewMeta: jest.fn().mockResolvedValue({ view_id: 'target-view', workspace_id: 'workspace', access_level: AccessLevel.ReadAndWrite }),
  });

  const { unmount } = render(<RowRelatedSubtables rowId='parent' />);

  await screen.findByTestId('native-database');
  await waitFor(() => expect(mockDatabase).toHaveBeenCalledWith(expect.objectContaining({
    compactSubtable: true,
    onRowCreated: expect.any(Function),
  })));
  const props = mockDatabase.mock.calls.at(-1)?.[0] as { onRowCreated?: (rowId: string) => Promise<void> };

  await act(async () => {
    await props.onRowCreated?.('new-child-row');
  });

  expect(mockUpdateRelationCell).toHaveBeenCalledWith({ insertedRowIds: ['new-child-row'] });
  expect(relation.toArray()).toEqual(['existing-row', 'new-child-row']);
  unmount();
  source.destroy();
  target.destroy();
  mockLineItems = false;
});
