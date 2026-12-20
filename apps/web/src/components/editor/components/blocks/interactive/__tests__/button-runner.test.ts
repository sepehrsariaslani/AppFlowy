import { createEditor } from 'slate';
import { withReact } from 'slate-react';
import * as Y from 'yjs';

import { withYjs } from '@/application/slate-yjs';
import { withTestingYDoc } from '@/application/slate-yjs/__tests__/withTestingYjsEditor';
import { withYHistory } from '@/application/slate-yjs/plugins/withHistory';
import { createBlock, getBlock, getChildrenArray, updateBlockParent } from '@/application/slate-yjs/utils/yjs';
import { BlockType, CollabOrigin, YjsEditorKey } from '@/application/types';
import { EditorContextState } from '@/components/editor/EditorContext';

import { agentApi } from '@/components/app/agents/api';

import { runButtonActions, runConfiguredButtonActions } from '../button-runner';

jest.mock('@/components/app/agents/api', () => ({ agentApi: jest.fn(), saveItem: jest.fn() }));

function setup() {
  const doc = withTestingYDoc('page');
  const root = doc.getMap(YjsEditorKey.data_section);
  const button = createBlock(root, { ty: BlockType.TemplateButtonBlock, data: {} });
  const page = getBlock('page', root);

  updateBlockParent(root, button, page, 0);
  const editor = withReact(withYHistory(withYjs(createEditor(), doc, { readOnly: false, localOrigin: CollabOrigin.Local })));

  editor.connect();
  const context = { workspaceId: 'workspace', viewId: 'page' } as EditorContextState;

  return {
    doc, root, editor, context, id: button.get(YjsEditorKey.block_id),
    children: getChildrenArray(page.get(YjsEditorKey.block_children), root),
    dispose() { editor.disconnect(); editor.undoManager.destroy(); doc.destroy(); },
  };
}

it('inserts real blocks after a button and supports undo', async () => {
  const f = setup();

  try {
    const progress: number[] = [];

    expect(await runButtonActions(f.editor, f.id, f.context,
      [{ type: 'insert_content', markdown: '# عنوان\n\nمتن' }], () => true, n => progress.push(n))).toBe('completed');
    expect(f.children.length).toBeGreaterThan(1);
    expect(f.children.get(0)).toBe(f.id);
    expect(progress).toEqual([1]);
    f.editor.undo();
    expect(f.children.toArray()).toEqual([f.id]);
  } finally { f.dispose(); }
});

it('rejects unsafe URLs before writing and refuses a read-only editor', async () => {
  const f = setup();

  try {
    const before = Y.encodeStateAsUpdate(f.doc);

    await expect(runButtonActions(f.editor, f.id, f.context, [
      { type: 'insert_content', markdown: 'متن' }, { type: 'open_url', url: 'javascript:alert(1)' },
    ], () => true, () => undefined)).rejects.toThrow('invalidUrl');
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    f.editor.readOnly = true;
    await expect(runButtonActions(f.editor, f.id, f.context,
      [{ type: 'insert_content', markdown: 'متن' }], () => true, () => undefined)).rejects.toThrow('changed');
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally { f.dispose(); }
});

it('does not send email or invoke a connected tool when confirmation is cancelled', async () => {
  const f = setup();

  try {
    const reasons: Array<string | undefined> = [];
    const confirm = (_message: string, reason?: 'agent' | 'email' | 'integration') => { reasons.push(reason); return false; };

    expect(await runButtonActions(f.editor, f.id, f.context, [
      { type: 'send_email', connection_id: 'mail', to: 'a@example.com', subject: 'سلام', message: 'متن' },
    ], confirm, () => { throw new Error('unexpected progress'); })).toBe('cancelled');
    expect(await runButtonActions(f.editor, f.id, f.context, [
      { type: 'run_integration', integration_id: 'connection', tool_name: 'send_webhook', arguments_json: '{}' },
    ], confirm, () => { throw new Error('unexpected progress'); })).toBe('cancelled');
    expect(reasons).toEqual(['email', 'integration']);
  } finally { f.dispose(); }
});

it('reserves URL windows before actions and closes them when cancelled', async () => {
  const f = setup();
  const popup = { opener: {}, location: { replace: jest.fn() }, close: jest.fn() };
  const open = jest.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);

  try {
    expect(await runButtonActions(f.editor, f.id, f.context, [
      { type: 'show_confirmation', message: 'ادامه؟' }, { type: 'open_url', url: 'https://example.com' },
    ], () => false, () => undefined)).toBe('cancelled');
    expect(open).toHaveBeenCalledWith('about:blank', '_blank');
    expect(popup.opener).toBeNull();
    expect(popup.location.replace).not.toHaveBeenCalled();
    expect(popup.close).toHaveBeenCalled();
  } finally { open.mockRestore(); f.dispose(); }
});

it('stops a row button when permission changes between actions', async () => {
  let writable = true;
  const inserted: string[] = [];

  await expect(runConfiguredButtonActions({
    row: { databaseId: 'database', rowId: 'row' },
    canRun: () => writable,
    insertContent: markdown => { inserted.push(markdown); writable = false; },
  }, { workspaceId: 'workspace', viewId: 'database' }, [
    { type: 'insert_content', markdown: '{{row_id}}' },
    { type: 'insert_content', markdown: 'بعدی' },
  ], () => true, () => undefined)).rejects.toThrow('changed');
  expect(inserted).toEqual(['row']);
});

it('rejects current-row actions outside a database before writing', async () => {
  const f = setup();

  try {
    const before = Y.encodeStateAsUpdate(f.doc);

    await expect(runButtonActions(f.editor, f.id, f.context, [
      { type: 'insert_content', markdown: 'متن' },
      { type: 'edit_current_row', cells_json: '{}' },
    ], () => true, () => undefined)).rejects.toThrow('invalidAction');
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally { f.dispose(); }
});

it('updates the clicked row with expanded values using the authenticated action API', async () => {
  jest.mocked(agentApi).mockResolvedValue({});
  const progress: number[] = [];

  await expect(runConfiguredButtonActions({
    row: { databaseId: 'database', rowId: 'row-1' },
    canRun: () => true,
    insertContent: () => { throw new Error('unexpected insertion'); },
  }, { workspaceId: 'workspace', viewId: 'page' }, [
    { type: 'edit_current_row', cells_json: '{"title":"{{row_id}}"}' },
  ], () => true, count => progress.push(count))).resolves.toBe('completed');
  expect(agentApi).toHaveBeenCalledWith('workspace', 'block-actions', 'POST', {
    type: 'update_database_row',
    args: { database_id: 'database', row_id: 'row-1', cells_json: '{"title":"row-1"}' },
  });
  expect(progress).toEqual([1]);
});

it('inserts above, at the beginning and at the end of the actual page', async () => {
  const f = setup();
  try {
    await runButtonActions(f.editor, f.id, f.context, [
      { type: 'insert_content', markdown: 'بالا', position: 'above' },
      { type: 'insert_content', markdown: 'ابتدا', position: 'top' },
      { type: 'insert_content', markdown: 'پایان', position: 'bottom' },
    ], () => true, () => undefined);
    expect(f.children.length).toBe(4);
    expect(f.children.get(2)).toBe(f.id);
    expect(f.children.toArray().indexOf(f.id)).toBe(2);
  } finally { f.dispose(); }
});

it('confirms filtered bulk edits and stops before writes when cancelled or too broad', async () => {
  const target = { canRun: () => true, insertContent: () => undefined };
  const action = { type: 'edit_pages' as const, mode: 'filter', database_id: 'db',
    filter_json: '{"operator":"and","conditions":[{"field_id":"status","operator":"equals","value":"ready"}]}',
    cells_json: '{"status":"done"}' };
  const context = { workspaceId: 'workspace', viewId: 'page' };
  jest.mocked(agentApi).mockReset().mockResolvedValueOnce({ row_ids: ['a', 'b'], total: 2, has_more: false });
  const confirm = jest.fn(() => false);
  await expect(runConfiguredButtonActions(target, context, [action], confirm, () => undefined)).resolves.toBe('cancelled');
  expect(confirm).toHaveBeenCalledWith('2', 'bulk');
  expect(agentApi).toHaveBeenCalledTimes(1);
  jest.mocked(agentApi).mockReset().mockResolvedValueOnce({ row_ids: ['a'], total: 101, has_more: true });
  await expect(runConfiguredButtonActions(target, context, [action], () => true, () => undefined)).rejects.toThrow('filterLimit');
  expect(agentApi).toHaveBeenCalledTimes(1);
  jest.mocked(agentApi).mockReset().mockResolvedValueOnce({ row_ids: ['a', 'b'], total: 2, has_more: false })
    .mockResolvedValue({});
  await runConfiguredButtonActions(target, context, [action], () => true, () => undefined);
  expect(agentApi).toHaveBeenCalledTimes(3);
  expect(agentApi).toHaveBeenLastCalledWith('workspace', 'block-actions', 'POST', {
    type: 'update_database_row', args: { database_id: 'db', row_id: 'b', cells_json: '{"status":"done"}' },
  });
});

it('requires confirmation for Slack and webhooks and navigates to the created row', async () => {
  const navigateToView = jest.fn();
  const context = { workspaceId: 'workspace', viewId: 'page', navigateToView };
  const target = { canRun: () => true, insertContent: () => undefined };
  jest.mocked(agentApi).mockReset();
  const confirm = jest.fn<boolean, [string, string?]>(() => false);
  await expect(runConfiguredButtonActions(target, context, [
    { type: 'send_webhook', url: 'https://hooks.example.com/test', headers_json: '{}' },
  ], confirm, () => undefined)).resolves.toBe('cancelled');
  await expect(runConfiguredButtonActions(target, context, [
    { type: 'send_slack', connection_id: 'connection', channel: 'C12345678', message: 'سلام' },
  ], confirm, () => undefined)).resolves.toBe('cancelled');
  expect(confirm.mock.calls.map(args => args[1])).toEqual(['webhook', 'slack']);
  expect(agentApi).not.toHaveBeenCalled();
  jest.mocked(agentApi).mockResolvedValueOnce({ row_id: 'row', view_id: 'view' });
  await runConfiguredButtonActions(target, context, [
    { type: 'add_page', database_id: 'db', cells_json: '{}' }, { type: 'open_page', page_id: '{{created_page_id}}' },
  ], () => true, () => undefined);
  expect(navigateToView).toHaveBeenCalledWith('view', 'row');
});

it('resolves notification recipients from the clicked row’s people property', async () => {
  jest.mocked(agentApi).mockReset().mockResolvedValue({});
  const target = { canRun: () => true, insertContent: () => undefined, row: { databaseId: 'db', rowId: 'row' } };
  const action = { type: 'send_notification' as const, recipient_mode: 'property', person_field_id: 'owner', message: 'سلام' };
  await runConfiguredButtonActions(target, { workspaceId: 'ws', viewId: 'page' }, [action], () => true, () => undefined);
  expect(agentApi).toHaveBeenCalledWith('ws', 'block-actions', 'POST', {
    type: 'send_notification', args: { database_id: 'db', row_id: 'row', person_field_id: 'owner', message: 'سلام' },
  });
  await expect(runConfiguredButtonActions({ ...target, row: undefined }, { workspaceId: 'ws', viewId: 'page' },
    [action], () => true, () => undefined)).rejects.toThrow('invalidAction');
});
