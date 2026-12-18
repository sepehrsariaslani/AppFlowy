import { act, renderHook } from '@testing-library/react';
import * as Y from 'yjs';

import type { DatabaseContextState } from '@/application/database-yjs/context';
import { FieldType } from '@/application/database-yjs/database.type';
import { createRelationField } from '@/application/database-yjs/fields/relation/utils';
import { markRelatedSubtable } from '@/application/database-yjs/related-subtables';
import { AccessLevel, type YDatabase, type YDatabaseRow, type YDoc, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

import { useRelatedSubtableRowActions } from '../useRelatedSubtableRowActions';

const mockUpdate = jest.fn();
jest.mock('@/application/database-yjs/dispatch/relation', () => ({ useUpdateRelationCell: () => mockUpdate }));

function fixture() {
  const docs: YDoc[] = [];
  const doc = () => { const result = new Y.Doc() as YDoc; docs.push(result); return result; };
  const database = (id: string, rowId: string) => {
    const result = doc();
    const db = new Y.Map() as YDatabase;
    const views = new Y.Map();
    const view = new Y.Map();
    const orders = new Y.Array<{ id: string }>();

    result.getMap(E.data_section).set(E.database, db);
    db.set(K.id, id);
    db.set(K.fields, new Y.Map());
    db.set(K.views, views);
    view.set(K.is_inline, true);
    orders.push([{ id: rowId }]);
    view.set(K.row_orders, orders);
    views.set('view', view);
    return { doc: result, db };
  };
  const source = database('source', 'parent');
  const target = database('target', 'child');
  const field = createRelationField('items', { database_id: 'target' });
  markRelatedSubtable(field, 'target');
  source.db.get(K.fields).set('items', field);
  const row = (id: string, databaseId: string, values: string[]) => {
    const result = doc();
    const data = new Y.Map() as YDatabaseRow;
    const cells = new Y.Map();
    const cell = new Y.Map();

    result.getMap(E.data_section).set(E.database_row, data);
    data.set(K.id, id);
    data.set(K.database_id, databaseId);
    data.set(K.cells, cells);
    cells.set('items', cell);
    cell.set(K.field_type, FieldType.Relation);
    cell.set(K.data, values);
    return result;
  };
  const parent = row('parent', 'source', ['child']);
  const child = row('child', 'target', []);
  const loadViewMeta = jest.fn(async (id: string) => ({
    view_id: id, workspace_id: 'workspace', access_level: AccessLevel.ReadAndWrite,
  }));
  const context = {
    databaseDoc: source.doc, databasePageId: 'source-view', activeViewId: 'source-view', workspaceId: 'workspace',
    canWrite: true, readOnly: false, rowMap: { parent }, loadViewMeta, createRow: jest.fn(async () => child),
  } as unknown as DatabaseContextState;
  return { source, target, parent, child, context, loadViewMeta, close: () => docs.forEach((item) => item.destroy()) };
}

it('checks both view permissions before unlinking and verifies the link was removed', async () => {
  const f = fixture();
  const { result, unmount } = renderHook(() => useRelatedSubtableRowActions(f.context, 'parent', 'items', f.target.doc, 'target-view'));
  try {
    await act(async () => { await result.current!.validate(['child']); });
    expect(f.loadViewMeta).toHaveBeenCalledWith('source-view', undefined, { authoritative: true });
    expect(f.loadViewMeta).toHaveBeenCalledWith('target-view', undefined, { authoritative: true });

    f.loadViewMeta.mockImplementation(async (id) => ({
      view_id: id, workspace_id: 'workspace', access_level: AccessLevel.ReadOnly,
    }));
    await expect(result.current!.unlink('child')).rejects.toThrow();
    expect(mockUpdate).not.toHaveBeenCalled();

    f.loadViewMeta.mockImplementation(async (id) => ({
      view_id: id, workspace_id: 'workspace', access_level: AccessLevel.ReadAndWrite,
    }));
    mockUpdate.mockImplementationOnce(async () => {
      const row = f.parent.getMap(E.data_section).get(E.database_row) as YDatabaseRow;
      row.get(K.cells).get('items')!.set(K.data, []);
    });
    await act(async () => { await result.current!.unlink('child'); });
    expect(mockUpdate).toHaveBeenCalledWith({ removedRowIds: ['child'] });
  } finally { unmount(); f.close(); mockUpdate.mockReset(); }
});

it('rejects a pending action if the source changes while permissions load', async () => {
  const f = fixture();
  let resolve!: () => void;
  const gate = new Promise<void>((done) => { resolve = done; });
  f.loadViewMeta.mockImplementation(async (id) => {
    await gate;
    return { view_id: id, workspace_id: 'workspace', access_level: AccessLevel.ReadAndWrite };
  });
  const { result, rerender, unmount } = renderHook(({ context }) =>
    useRelatedSubtableRowActions(context, 'parent', 'items', f.target.doc, 'target-view'),
  { initialProps: { context: f.context } });
  try {
    const pending = result.current!.validate(['child']);
    rerender({ context: { ...f.context, readOnly: true } });
    resolve();
    await expect(pending).rejects.toThrow();
    expect(mockUpdate).not.toHaveBeenCalled();
  } finally { unmount(); f.close(); mockUpdate.mockReset(); }
});
