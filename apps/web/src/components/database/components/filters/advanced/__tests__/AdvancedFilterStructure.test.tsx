import { act, fireEvent, render, screen } from '@testing-library/react';
import * as Y from 'yjs';

import { readAdvancedFilterStructure } from '@/application/database-yjs/advanced-filter-move';
import { DatabaseContext, type DatabaseContextState } from '@/application/database-yjs/context';
import { FilterType } from '@/application/database-yjs/database.type';
import {
  YjsDatabaseKey,
  YjsEditorKey,
  type YDatabaseFilter,
  type YDatabaseFilters,
  type YDoc,
} from '@/application/types';

import { AdvancedFilterStructure } from '../AdvancedFilterStructure';

type AnyConfig = Record<string, (...args: never[]) => unknown> & { element?: HTMLElement };
const mockAdapter = { dropTargets: [] as AnyConfig[] };

jest.mock('@atlaskit/pragmatic-drag-and-drop/element/adapter', () => ({
  draggable: () => () => undefined,
  dropTargetForElements: (config: AnyConfig) => {
    mockAdapter.dropTargets.push(config);
    return () => undefined;
  },
}));

jest.mock('@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge', () => ({
  attachClosestEdge: (data: Record<string, unknown>) => ({ ...data, closestEdge: 'top' }),
  extractClosestEdge: (data: Record<string, unknown>) => data.closestEdge ?? null,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { name?: string }) => (values?.name ? `${key}:${values.name}` : key),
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

  for (const [id, name] of [
    ['status', 'Status'],
    ['priority', 'Priority'],
    ['owner', 'Owner'],
  ]) {
    const field = new Y.Map<unknown>();

    fields.set(id, field);
    field.set(YjsDatabaseKey.name, name);
  }

  filters.push([
    node('root', FilterType.And, [
      node('group', FilterType.Or, [node('status', FilterType.Data), node('priority', FilterType.Data)]),
      node('owner', FilterType.Data),
    ]),
  ]);

  const context: DatabaseContextState = {
    activeViewId: 'grid-view',
    canWrite: true,
    databaseDoc,
    databasePageId: 'grid-view',
    readOnly: false,
    rowMap: {},
    workspaceId: 'workspace',
  };
  const ids = (parent: string) =>
    readAdvancedFilterStructure(filters)
      ?.filter(({ parentId }) => parentId === parent)
      .map(({ id }) => id);

  return { context, ids };
}

describe('AdvancedFilterStructure', () => {
  beforeEach(() => {
    mockAdapter.dropTargets = [];
  });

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

  it('moves a filter into a nested group when dropped in its center', () => {
    const { context, ids } = fixture();
    const { container, unmount } = render(
      <DatabaseContext.Provider value={context}>
        <AdvancedFilterStructure />
      </DatabaseContext.Provider>
    );

    fireEvent.click(screen.getByText('advancedFilterStructure.title'));
    const targetRow = container.querySelector('[data-filter-id="group"]');
    const target = mockAdapter.dropTargets.find(({ element }) => element === targetRow);
    const onDrop = target?.onDrop as unknown as (args: unknown) => void;

    expect(targetRow).not.toBeNull();
    expect(onDrop).toBeDefined();
    act(() => {
      onDrop({
        self: { data: { placement: 'inside' } },
        source: {
          data: {
            type: 'advanced-filter-entry',
            instanceId: targetRow?.getAttribute('data-filter-instance'),
            id: 'owner',
          },
        },
      });
    });

    expect(ids('root')).toEqual(['group']);
    expect(ids('group')).toEqual(['status', 'priority', 'owner']);
    unmount();
    context.databaseDoc.destroy();
  });

  it('reorders sibling conditions when dropped on a row edge', () => {
    const { context, ids } = fixture();
    const { container, unmount } = render(
      <DatabaseContext.Provider value={context}>
        <AdvancedFilterStructure />
      </DatabaseContext.Provider>
    );

    fireEvent.click(screen.getByText('advancedFilterStructure.title'));
    const targetRow = container.querySelector('[data-filter-id="status"]');
    const target = mockAdapter.dropTargets.find(({ element }) => element === targetRow);
    const onDrop = target?.onDrop as unknown as (args: unknown) => void;

    act(() => {
      onDrop({
        self: { data: { placement: 'edge', closestEdge: 'top' } },
        source: {
          data: {
            type: 'advanced-filter-entry',
            instanceId: targetRow?.getAttribute('data-filter-instance'),
            id: 'priority',
          },
        },
      });
    });

    expect(ids('group')).toEqual(['priority', 'status']);
    unmount();
    context.databaseDoc.destroy();
  });

  it('rejects a drop that would move a group inside its own descendant', () => {
    const { context, ids } = fixture();
    const { container, unmount } = render(
      <DatabaseContext.Provider value={context}>
        <AdvancedFilterStructure />
      </DatabaseContext.Provider>
    );

    fireEvent.click(screen.getByText('advancedFilterStructure.title'));
    const targetRow = container.querySelector('[data-filter-id="status"]');
    const target = mockAdapter.dropTargets.find(({ element }) => element === targetRow);
    const canDrop = target?.canDrop as unknown as (args: unknown) => boolean;

    expect(
      canDrop({
        source: {
          data: {
            type: 'advanced-filter-entry',
            instanceId: targetRow?.getAttribute('data-filter-instance'),
            id: 'priority',
          },
        },
      })
    ).toBe(true);
    expect(
      canDrop({
        source: { data: { type: 'advanced-filter-entry', instanceId: 'another-database', id: 'priority' } },
      })
    ).toBe(false);
    expect(
      canDrop({
        source: {
          data: {
            type: 'advanced-filter-entry',
            instanceId: targetRow?.getAttribute('data-filter-instance'),
            id: 'group',
          },
        },
      })
    ).toBe(false);
    expect(ids('root')).toEqual(['group', 'owner']);
    expect(ids('group')).toEqual(['status', 'priority']);
    unmount();
    context.databaseDoc.destroy();
  });
});
