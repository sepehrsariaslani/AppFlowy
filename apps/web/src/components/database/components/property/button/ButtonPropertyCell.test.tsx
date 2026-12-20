import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';

import { writeButtonProperty } from '@/application/database-yjs/button-property';
import { FieldType } from '@/application/database-yjs/database.type';
import { type YDatabaseField, YjsDatabaseKey as K, YjsEditorKey } from '@/application/types';
import { runConfiguredButtonActions } from '@/components/editor/components/blocks/interactive/button-runner';

import { ButtonPropertyCell } from './ButtonPropertyCell';

let context: { databaseDoc: Y.Doc; workspaceId: string; databasePageId: string; readOnly: boolean; canWrite: boolean };
let field: YDatabaseField;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/application/database-yjs/context', () => ({
  ...jest.requireActual('@/application/database-yjs/context'),
  useDatabaseContext: () => context,
}));
jest.mock('@/application/database-yjs/selector', () => ({
  ...jest.requireActual('@/application/database-yjs/selector'),
  useFieldSelector: () => ({ field }),
}));
jest.mock('@/components/editor/components/blocks/interactive/button-runner', () => ({
  runConfiguredButtonActions: jest.fn(),
}));

beforeEach(() => {
  const databaseDoc = new Y.Doc();
  const data = databaseDoc.getMap(YjsEditorKey.data_section);
  const database = new Y.Map();
  const fields = new Y.Map();
  field = new Y.Map() as YDatabaseField;
  fields.set('button', field);
  database.set(K.id, 'database');
  database.set(K.fields, fields);
  data.set(YjsEditorKey.database, database);
  field.set(K.type, FieldType.RichText);
  writeButtonProperty(field, { label: 'ثبت', actions: [{ type: 'show_confirmation', message: 'ادامه؟' }] });
  context = { databaseDoc, workspaceId: 'workspace', databasePageId: 'page', readOnly: false, canWrite: true };
  jest.mocked(runConfiguredButtonActions).mockResolvedValue('completed');
});

afterEach(() => { context.databaseDoc.destroy(); jest.clearAllMocks(); });

it('runs the configured actions against the clicked row', async () => {
  render(<ButtonPropertyCell fieldId='button' rowId='row-1' />);
  fireEvent.click(screen.getByRole('button', { name: 'ثبت' }));
  await waitFor(() => expect(runConfiguredButtonActions).toHaveBeenCalled());
  const [target, location, actions] = jest.mocked(runConfiguredButtonActions).mock.calls[0];

  expect(target.row).toEqual({ databaseId: 'database', rowId: 'row-1' });
  expect(target.canRun()).toBe(true);
  expect(location).toMatchObject({ workspaceId: 'workspace', viewId: 'page' });
  expect(actions).toEqual([{ type: 'show_confirmation', message: 'ادامه؟' }]);
  context.canWrite = false;
  expect(target.canRun()).toBe(false);
});

it('disables execution for read-only access', () => {
  context.readOnly = true;
  render(<ButtonPropertyCell fieldId='button' rowId='row-2' />);
  const button = screen.getByRole('button', { name: 'ثبت' });

  expect((button as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(button);
  expect(runConfiguredButtonActions).not.toHaveBeenCalled();
});
