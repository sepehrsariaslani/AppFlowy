import { fireEvent, render, screen } from '@testing-library/react';
import * as Y from 'yjs';

import { readAdvancedFilterStructure } from '@/application/database-yjs/advanced-filter-move';
import { DatabaseContext, type DatabaseContextState } from '@/application/database-yjs/context';
import { FilterType } from '@/application/database-yjs/database.type';
import { YjsDatabaseKey, YjsEditorKey, type YDatabaseFilter, type YDatabaseFilters, type YDoc } from '@/application/types';

import { AdvancedFilterStructure } from '../AdvancedFilterStructure';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { name?: string }) => values?.name ? `${key}:${values.name}` : key,
  }),
}));

function node(id: string, kind: FilterType, children?: YDatabaseFilter[]) {
  const result = new Y.Map<unknown>();

  result.set(YjsDatabaseKey.id, id);
  result.set(YjsDatabaseKey.filter_type, kind);
  if (children) {
    const array = new Y.Array<YDatabaseFilter>();

    array.push(children);
    result.set(YjsDatabaseKey.children, array);
  } else {
    result.set(YjsDatabaseKey.field_id, id);
  }
  return result as YDatabaseFilter;
}

function fixture() {
  const databaseDoc = new Y.Doc({ guid: 'filter-structure-test' }) as YDoc;
  const sharedRoot = databaseDoc.getMap(YjsEditorKey.data_section);
  const database = new Y.Map<unknown>();
  const views = new Y.Map<unknown>();
  const fields = new Y.Map<unknown>();
  const view = new Y.Map<unknown>();
  const filters = new Y.Array<YDatabaseFilter>() as YDatabaseFilters;

  sharedRoot.set(YjsEditorKey.database, database);
  database.set(YjsDatabaseKey.views, views);
  database.set(YjsDatabaseKey.fields, fields);
  views.set('grid-view', view);
  view.set(YjsDatabaseKey.filters, filters);

  for (const [id, name] of [['status', 'Status'], ['priority', 'Priority'], ['owner', 'Owner']]) {
    const field = new Y.Map<unknown>();

    fields.set(id, field);
    field.set(YjsDatabaseKey.name, name);
  }
  filters.push([node('root', FilterType.And, [
    node('group', FilterType.Or, [node('status', FilterType.Data), node('priority', FilterType.Data)]),
    node('owner', FilterType.Data),
  ])]);

  const context: DatabaseContextState = {
    activeViewId: 'grid-view',
    canWrite: true,
    databaseDoc,
    databasePageId: 'grid-view',
    readOnly: false,
    rowMap: {},
    workspaceId: 'workspace',
  };
  const ids = (parent: string) => readAdvancedFilterStructure(filters)
    ?.filter(({ parentId }) => parentId === parent).map(({ id }) => id);

  return { context, ids };
}

describe('AdvancedFilterStructure', () => {
  it('moves a real Yjs filter through the Grid panel and preserves sibling order', () => {
    const { context, ids } = fixture();
    const { unmount } = render(
      <DatabaseContext.Provider value={context}>
        <AdvancedFilterStructure />
      </DatabaseContext.Provider>
    );

    fireEvent.click(screen.getByText('advancedFilterStructure.title'));
    fireEvent.click(screen.getByRole('button', { name: 'advancedFilterStructure.up:Priority' }));
    expect(ids('group')).toEqual(['priority', 'status']);
    fireEvent.change(screen.getByRole('combobox', { name: 'advancedFilterStructure.destination:Priority' }), {
      target: { value: 'root' },
    });
    expect(ids('group')).toEqual(['status']);
    expect(ids('root')).toEqual(['group', 'owner', 'priority']);

    unmount();
    context.databaseDoc.destroy();
  });

  it('does not offer a mutation without explicit write access', () => {
    const { context, ids } = fixture();
    const { unmount } = render(
      <DatabaseContext.Provider value={{ ...context, canWrite: false }}>
        <AdvancedFilterStructure />
      </DatabaseContext.Provider>
    );

    expect(screen.queryByText('advancedFilterStructure.title')).toBeNull();
    expect(ids('group')).toEqual(['status', 'priority']);
    unmount();
    context.databaseDoc.destroy();
  });
});
