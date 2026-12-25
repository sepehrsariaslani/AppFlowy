import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';

import { FieldType } from '@/application/database-yjs/database.type';
import { View, YjsDatabaseKey, YjsEditorKey } from '@/application/types';
import { filterAndSortLibrary, LibraryCatalog, type LibraryItem } from '../LibraryCatalog';
import { createLibraryRenderData } from '../library-render-data';
import type { NativeLibraryDatabaseDetails } from '../native-database-library';

jest.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t, i18n: { language: 'fa', resolvedLanguage: 'fa' } }) };
});
jest.mock('@/components/database/grid/GridGroupingContext', () => ({
  GridGroupingProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/components/database/list/ListGroupingContext', () => ({
  ListGroupingProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/components/database/grid', () => ({
  Grid: () => {
    const { useDatabaseContext } = jest.requireActual('@/application/database-yjs/context');
    const { YjsEditorKey, YjsDatabaseKey } = jest.requireActual('@/application/types');
    const context = useDatabaseContext();
    const database = context.databaseDoc.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database);
    const view = database.get(YjsDatabaseKey.views).get(context.activeViewId);
    const fields = database.get(YjsDatabaseKey.fields);
    const fieldIds = view.get(YjsDatabaseKey.field_orders).toArray().map(({ id }: { id: string }) => id);
    return <div data-testid='native-grid'>
      <button onClick={() => context.readOnlyPresentation.onSortField('owner')}>sort</button>
      {fieldIds.map((id: string) => <span key={id} data-testid={`catalog-column-${id}`}>{fields.get(id).get(YjsDatabaseKey.name)}</span>)}
      {view.get(YjsDatabaseKey.row_orders).toArray().map(({ id }: { id: string }) =>
        <div key={id}><button onClick={() => context.navigateToRow(id)}>{id}</button>
          {fieldIds.map((fieldId: string) => <div key={fieldId}>{context.readOnlyPresentation.renderCell?.(id, fieldId)}</div>)}
          {context.readOnlyPresentation.renderRowActions(id)}</div>)}
    </div>;
  },
}));
jest.mock('@/components/database/list/List', () => ({
  List: () => {
    const { useDatabaseContext } = jest.requireActual('@/application/database-yjs/context');
    const context = useDatabaseContext();
    return <div data-testid='native-list'>{Object.keys(context.rowMap).map((id) =>
      <div key={id}><button onClick={() => context.navigateToRow(id)}>{id}</button>{context.readOnlyPresentation.renderRowActions(id)}</div>)}</div>;
  },
}));

function item(id: string, name: string, owner: string, edited = '2026-12-22T12:00:00Z'): LibraryItem {
  return {
    databaseId: id, viewId: `view-${id}`, viewIds: [`view-${id}`],
    view: { name, last_edited_time: edited, extra: {
      hambaft_library: { version: 1, owner, status: 'فعال', description: 'شرح', properties: [{ id: 'p', name: 'نوع', value: 'نمونه' }] },
    } } as View,
  };
}
const items = [item('1', 'کتاب', 'مریم'), item('2', 'صفحات', 'علی', '2026-12-20T12:00:00Z')];

function Catalog({ onOpen = jest.fn() }: { onOpen?: (id: string) => void }) {
  const [query, setQuery] = useState('');
  return <LibraryCatalog items={items} query={query} onQueryChange={setQuery} onOpen={onOpen} renderDetails={(item) => <button>details {item.databaseId}</button>} />;
}

const nativeProperty: NativeLibraryDatabaseDetails = {
  canEdit: true,
  rowRevision: 'a'.repeat(64),
  properties: [{ id: 'field-text', name: 'متن', fieldType: 'text', value: 'قدیمی', editable: true }],
};

it('searches normalized titles and metadata and keeps missing values last when sorting', () => {
  expect(filterAndSortLibrary(items, 'كتاب', null, 'fa-IR')).toEqual([items[0]]);
  expect(filterAndSortLibrary(items, 'نمونه', null, 'fa-IR')).toHaveLength(2);
  const missing = { ...items[0], view: { ...items[0].view, extra: null } };
  expect(filterAndSortLibrary([missing, items[1]], '', { column: 'owner', direction: 'descending' }, 'fa-IR'))
    .toEqual([items[1], missing]);
  expect(filterAndSortLibrary(items, '', { column: 'lastEdited', direction: 'ascending' }, 'fa-IR'))
    .toEqual([items[1], items[0]]);
});

it('connects the existing grid and list to catalog sorting, details and navigation', () => {
  const onOpen = jest.fn();
  render(<Catalog onOpen={onOpen} />);
  const grid = screen.getByTestId('native-grid');
  fireEvent.click(within(grid).getByRole('button', { name: 'sort' }));
  fireEvent.click(within(grid).getByRole('button', { name: 'view-2' }));
  expect(onOpen).toHaveBeenCalledWith('view-2');
  expect(within(grid).getByRole('button', { name: 'details 1' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'databaseLibrary.listView' }));
  const list = screen.getByTestId('native-list');
  fireEvent.click(within(list).getByRole('button', { name: 'view-1' }));
  expect(onOpen).toHaveBeenCalledWith('view-1');
  fireEvent.click(screen.getByRole('button', { name: 'databaseLibrary.gridView' }));
  expect(screen.getByTestId('native-grid')).toBeInTheDocument();
});

it('projects database properties as horizontal columns and edits their values in place', async () => {
  const onPropertyUpdate = jest.fn().mockResolvedValue(undefined);
  const details = new Map<string, NativeLibraryDatabaseDetails>([['1', nativeProperty]]);
  const query = '';

  render(<LibraryCatalog items={items} query={query} onQueryChange={jest.fn()} onOpen={jest.fn()}
    renderDetails={() => null} nativeDetailsByDatabaseId={details} onPropertyUpdate={onPropertyUpdate} />);

  expect(screen.getByTestId('catalog-column-property:field-text')).toHaveTextContent('متن');
  const value = screen.getByRole('button', { name: 'databaseLibrary.editProperty متن کتاب' });

  fireEvent.click(value);
  const input = screen.getByRole('textbox', { name: 'databaseLibrary.editProperty متن کتاب' });

  fireEvent.change(input, { target: { value: 'جدید' } });
  await act(async () => fireEvent.blur(input));
  await waitFor(() => expect(onPropertyUpdate).toHaveBeenCalledWith(
    '1', nativeProperty.properties[0], 'جدید', nativeProperty.rowRevision
  ));
});

it('shows a recoverable empty search state', () => {
  render(<Catalog />);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ناموجود' } });
  expect(screen.getByText('databaseLibrary.noResults')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'databaseLibrary.clearSearch' }));
  expect(screen.getByTestId('native-grid')).toBeInTheDocument();
});

it('projects only supplied metadata into detached, read-only render documents', () => {
  const projection = createLibraryRenderData('local', 'grid', [
    { id: 'name', label: 'نام', width: 300 }, { id: 'owner', label: 'مالک', width: 140, fieldType: FieldType.Number },
  ], [{ id: 'view-1', values: { name: 'کتاب', owner: 'مریم' } }]);
  const database = projection.databaseDoc.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as any;
  const view = database.get(YjsDatabaseKey.views).get(projection.viewId);
  expect(view.get(YjsDatabaseKey.row_orders).toJSON()).toEqual([{ id: 'view-1', height: 36 }]);
  const row = projection.rowMap['view-1'].getMap(YjsEditorKey.data_section).get(YjsEditorKey.database_row) as any;
  expect(row.get(YjsDatabaseKey.cells).get('owner').get(YjsDatabaseKey.data)).toBe('مریم');
  expect(database.get(YjsDatabaseKey.fields).get('name').get(YjsDatabaseKey.is_primary)).toBe(true);
  expect(database.get(YjsDatabaseKey.fields).get('owner').get(YjsDatabaseKey.type)).toBe(FieldType.Number);
  expect(projection.rowMap['view-1']).not.toBe(projection.databaseDoc);
});
