import * as Y from 'yjs';

import { FieldType } from '@/application/database-yjs/database.type';
import { createRelationField } from '@/application/database-yjs/fields/relation/utils';
import { YDoc, YjsDatabaseKey } from '@/application/types';
import { WorkspaceDatabaseWithViews } from '@/application/services/services.type';

import { buildGraphModel, GraphNode } from '../graph-data';
import { normalizeGraphBlockMarker } from '../graph-block-data';
import { fitGraphViewport, layoutGraph } from '../graph-layout';

const mockApiGet = jest.fn();

jest.mock('@/application/services/js-services/http/core', () => ({
  executeAPIRequest: async (request: () => Promise<{ data?: { data?: unknown } }> | undefined) => {
    const response = await request();

    return response?.data?.data;
  },
  getAxios: () => ({ get: mockApiGet }),
}));

function viewItem(viewId: string, name: string) {
  return { view_id: viewId, name, layout: 0, is_container: false, embedded: false, parent_view_id: null };
}

function databaseEntry(databaseId: string, viewId: string, name: string): WorkspaceDatabaseWithViews {
  return { database_id: databaseId, views: [viewItem(viewId, name)] };
}

type TestField = { id: string; value: Y.Map<unknown> };

function field(id: string, name: string, type: FieldType, primary = false): TestField {
  const value = new Y.Map<unknown>();

  value.set(YjsDatabaseKey.id, id);
  value.set(YjsDatabaseKey.name, name);
  value.set(YjsDatabaseKey.type, type);
  value.set(YjsDatabaseKey.is_primary, primary);
  if (type !== FieldType.Relation) value.set(YjsDatabaseKey.type_option, new Y.Map());
  return { id, value };
}

function databaseDoc(databaseId: string, viewId: string, rowIds: string[], fields: TestField[]): YDoc {
  const doc = new Y.Doc({ guid: databaseId }) as YDoc;
  const database = new Y.Map<unknown>();
  const fieldMap = new Y.Map<unknown>();
  const views = new Y.Map<unknown>();
  const view = new Y.Map<unknown>();
  const rowOrders = new Y.Array<unknown>();

  fields.forEach(({ id, value }) => fieldMap.set(id, value));
  rowOrders.push(rowIds.map((id) => ({ id, height: 36 })));
  view.set(YjsDatabaseKey.row_orders, rowOrders);
  views.set(viewId, view);
  database.set(YjsDatabaseKey.fields, fieldMap);
  database.set(YjsDatabaseKey.views, views);
  doc.getMap('data').set('database', database);
  return doc;
}

function relationRows(details: Record<string, unknown[]>) {
  return Object.entries(details).map(([id, cellMap]) => ({
    id,
    cells: Object.fromEntries(Object.entries(cellMap).map(([fieldId, data]) => [fieldId, { data }])),
  }));
}

beforeEach(() => mockApiGet.mockReset());

it('builds relation and verified reciprocal backlink edges from authorized rows', async () => {
  const sourceRelation = createRelationField('relation-field', {
    database_id: 'db-target',
    is_two_way: true,
    reciprocal_field_id: 'backlink-field',
  });
  const targetBacklink = createRelationField('backlink-field', {
    database_id: 'db-source',
    is_two_way: true,
    reciprocal_field_id: 'relation-field',
  });
  const sourceDoc = databaseDoc(
    'db-source',
    'view-source',
    ['row-a'],
    [
      field('title-a', 'Name', FieldType.RichText, true),
      field('effort', 'Effort', FieldType.Number),
      { id: 'relation-field', value: sourceRelation },
    ]
  );
  const targetDoc = databaseDoc(
    'db-target',
    'view-target',
    ['row-b'],
    [field('title-b', 'Name', FieldType.RichText, true), { id: 'backlink-field', value: targetBacklink }]
  );
  const databases = [
    databaseEntry('db-source', 'view-source', 'Projects'),
    {
      database_id: 'db-target',
      views: [viewItem('view-empty', 'Empty view'), viewItem('view-target', 'Tasks')],
    },
  ];
  const docs = new Map([
    ['db-source', sourceDoc],
    ['db-target', targetDoc],
  ]);

  mockApiGet.mockImplementation((url: string) => {
    const databaseId = url.includes('/db-target/') ? 'db-target' : 'db-source';
    const rows =
      databaseId === 'db-source'
        ? relationRows({ 'row-a': { 'title-a': ['Project A'], effort: ['4.5'], 'relation-field': ['row-b'] } })
        : relationRows({ 'row-b': { 'title-b': ['Task B'], 'backlink-field': ['row-a'] } });

    return Promise.resolve({ data: { code: 0, message: 'OK', data: rows } });
  });

  const model = await buildGraphModel({
    workspaceId: 'workspace',
    source: databases[0],
    sourceViewId: 'view-source',
    depth: 1,
    databases,
    loadDatabase: async (id) => docs.get(id)!,
    untitled: 'Untitled',
  });

  expect(model.nodes.map((node) => node.title)).toEqual(
    expect.arrayContaining(['Projects', 'Project A', 'Empty view', 'Task B'])
  );
  expect(model.nodes.find((node) => node.rowId === 'row-a')?.values.effort).toBe(4.5);
  expect(model.edges).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ type: 'relation', from: 'record:db-source:row-a', to: 'record:db-target:row-b' }),
      expect.objectContaining({ type: 'backlink', from: 'record:db-target:row-b', to: 'record:db-source:row-a' }),
    ])
  );
  expect(model.nodes.find((node) => node.rowId === 'row-b')?.viewId).toBe('view-target');
  expect(model.fields.map((item) => item.name)).toContain('Name');
});

it('does not reveal related rows when the related database cannot be loaded', async () => {
  const relation = createRelationField('relation-field', { database_id: 'db-private' });
  const sourceDoc = databaseDoc(
    'db-source',
    'view-source',
    ['row-a'],
    [field('title-a', 'Name', FieldType.RichText, true), { id: 'relation-field', value: relation }]
  );
  const databases = [
    databaseEntry('db-source', 'view-source', 'Projects'),
    databaseEntry('db-private', 'view-private', 'Private'),
  ];

  mockApiGet.mockResolvedValue({
    data: {
      code: 0,
      message: 'OK',
      data: relationRows({
        'row-a': { 'title-a': ['Visible project'], 'relation-field': ['hidden-row'] },
      }),
    },
  });

  const model = await buildGraphModel({
    workspaceId: 'workspace',
    source: databases[0],
    sourceViewId: 'view-source',
    depth: 1,
    databases,
    loadDatabase: async (id) => {
      if (id === 'db-private') throw new Error('forbidden');
      return sourceDoc;
    },
    untitled: 'Untitled',
  });

  expect(model.nodes.map((node) => node.title)).not.toContain('Private');
  expect(model.nodes.some((node) => node.rowId === 'hidden-row')).toBe(false);
  expect(model.edges.some((edge) => edge.to.endsWith(':hidden-row'))).toBe(false);
});

it('limits traversal depth and renders a large graph within a finite layout', async () => {
  const sourceDoc = databaseDoc(
    'db-source',
    'view-source',
    ['row-a'],
    [field('title-a', 'Name', FieldType.RichText, true)]
  );
  const databases = [databaseEntry('db-source', 'view-source', 'Projects')];

  mockApiGet.mockResolvedValue({
    data: { code: 0, message: 'OK', data: relationRows({ 'row-a': { 'title-a': ['Project A'] } }) },
  });
  const model = await buildGraphModel({
    workspaceId: 'workspace',
    source: databases[0],
    sourceViewId: 'view-source',
    depth: 0,
    databases,
    loadDatabase: async () => sourceDoc,
    untitled: 'Untitled',
  });
  const largeNodes: GraphNode[] = Array.from({ length: 350 }, (_, index) => ({
    id: `record:db:${index}`,
    type: 'record',
    title: `Record ${index}`,
    databaseId: 'db',
    viewId: 'view',
    depth: index % 3,
    rowId: String(index),
    values: {},
    fieldNames: {},
  }));
  const layout = layoutGraph(largeNodes);
  const fit = fitGraphViewport(layout.width, layout.height, 360, 480);

  expect(model.nodes.filter((node) => node.type === 'record')).toHaveLength(1);
  expect(layout.points.size).toBe(350);
  expect(Number.isFinite(layout.width) && Number.isFinite(layout.height)).toBe(true);
  expect(fit.scale).toBeGreaterThan(0);
  expect(fit.scale).toBeLessThanOrEqual(1);
  expect(layout.width * fit.scale).toBeLessThanOrEqual(328);
});

it('caps related-row fanout before requesting more than the graph record limit', async () => {
  const rowIds = Array.from({ length: 350 }, (_, index) => `source-${index}`);
  const targetIds = Array.from({ length: 5000 }, (_, index) => `target-${index}`);
  const relation = createRelationField('relation-field', { database_id: 'db-target' });
  const sourceDoc = databaseDoc('db-source', 'view-source', rowIds, [
    field('title', 'Name', FieldType.RichText, true),
    { id: 'relation-field', value: relation },
  ]);
  const targetDoc = databaseDoc('db-target', 'view-target', targetIds, [
    field('target-title', 'Name', FieldType.RichText, true),
  ]);
  const databases = [
    databaseEntry('db-source', 'view-source', 'Projects'),
    databaseEntry('db-target', 'view-target', 'Tasks'),
  ];
  const loadDatabase = jest.fn(async (id: string) => (id === 'db-source' ? sourceDoc : targetDoc));

  mockApiGet.mockImplementation((url: string, options: { params: { ids: string } }) => {
    expect(url).toContain('/db-source/');
    const ids = options.params.ids.split(',');
    const data = Object.fromEntries(
      ids.map((id) => [
        id,
        {
          title: [`Title ${id}`],
          ...(id === rowIds[0] ? { 'relation-field': targetIds } : {}),
        },
      ])
    );

    return Promise.resolve({ data: { code: 0, message: 'OK', data: relationRows(data) } });
  });

  const model = await buildGraphModel({
    workspaceId: 'workspace',
    source: databases[0],
    sourceViewId: 'view-source',
    depth: 1,
    databases,
    loadDatabase,
    untitled: 'Untitled',
  });

  expect(model.nodes.filter((node) => node.type === 'record')).toHaveLength(350);
  expect(model.nodes.length).toBeLessThanOrEqual(358);
  expect(model.truncated).toBe(true);
  expect(loadDatabase.mock.calls.map(([id]) => id)).toEqual(['db-source']);
  expect(mockApiGet.mock.calls).toHaveLength(2);
  expect(mockApiGet.mock.calls.every(([, options]) => options.params.ids.split(',').length <= 200)).toBe(true);
});

it('caps rendered edges when authorized rows have dense relations', async () => {
  const rowIds = Array.from({ length: 350 }, (_, index) => `row-${index}`);
  const relation = createRelationField('relation-field', { database_id: 'db-source' });
  const sourceDoc = databaseDoc('db-source', 'view-source', rowIds, [
    field('title', 'Name', FieldType.RichText, true),
    { id: 'relation-field', value: relation },
  ]);
  const databases = [databaseEntry('db-source', 'view-source', 'Projects')];
  const rows = Object.fromEntries(rowIds.map((id) => [id, { title: [id], 'relation-field': rowIds }]));

  mockApiGet.mockResolvedValue({ data: { code: 0, message: 'OK', data: relationRows(rows) } });

  const model = await buildGraphModel({
    workspaceId: 'workspace',
    source: databases[0],
    sourceViewId: 'view-source',
    depth: 1,
    databases,
    loadDatabase: async () => sourceDoc,
    untitled: 'Untitled',
  });

  expect(model.edges).toHaveLength(1200);
  expect(model.truncated).toBe(true);
});

it('normalizes and preserves saved source, filters, and viewport settings', () => {
  expect(
    normalizeGraphBlockMarker({
      version: 1,
      revision: 4,
      sourceDatabaseId: 'db',
      sourceViewId: 'view',
      depth: 3,
      nodeTypes: ['record'],
      edgeTypes: ['relation', 'dependency'],
      colorFieldId: 'status',
      sizeFieldId: 'effort',
      viewport: { x: 18, y: -4, scale: 1.4 },
    })
  ).toMatchObject({
    revision: 4,
    sourceDatabaseId: 'db',
    sourceViewId: 'view',
    depth: 3,
    nodeTypes: ['record'],
    edgeTypes: ['relation', 'dependency'],
    colorFieldId: 'status',
    sizeFieldId: 'effort',
    viewport: { x: 18, y: -4, scale: 1.4 },
  });
});
