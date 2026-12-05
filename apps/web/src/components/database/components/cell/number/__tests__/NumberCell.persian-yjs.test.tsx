import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';

import { DatabaseContext, FieldType } from '@/application/database-yjs';
import { createCell, createRowDoc } from '@/application/database-yjs/__tests__/test-helpers';
import { YjsDatabaseKey, YjsEditorKey } from '@/application/types';
import NumberCellEditing from '../NumberCellEditing';

it('persists Persian digits as a decimal through the real Yjs cell update', async () => {
  const databaseDoc = new Y.Doc({ guid: 'db' });
  const database = new Y.Map();
  const fields = new Y.Map();
  const field = new Y.Map();
  const row = createRowDoc('row', 'db', { n: createCell(FieldType.Number, '0') });

  field.set(YjsDatabaseKey.id, 'n');
  field.set(YjsDatabaseKey.type, FieldType.Number);
  fields.set('n', field);
  database.set(YjsDatabaseKey.fields, fields);
  databaseDoc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database, database);
  const context = { databaseDoc, rowMap: { row }, readOnly: false, activeViewId: 'v', databasePageId: 'v', workspaceId: 'w' };

  render(<DatabaseContext.Provider value={context as never}><NumberCellEditing defaultValue='0' fieldId='n' rowId='row' /></DatabaseContext.Provider>);
  const input = screen.getByRole('textbox');

  fireEvent.change(input, { target: { value: '۱۲۳۴۵۶۷۸۹' } });
  fireEvent.blur(input);
  await waitFor(() => {
    const databaseRow = row.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database_row) as Y.Map<unknown>;
    const cells = databaseRow.get(YjsDatabaseKey.cells) as Y.Map<Y.Map<unknown>>;

    expect(cells.get('n')?.get(YjsDatabaseKey.data)).toBe('123456789');
  });
});
