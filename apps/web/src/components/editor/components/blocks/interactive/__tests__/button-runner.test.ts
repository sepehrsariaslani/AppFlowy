import { createEditor } from 'slate';
import { withReact } from 'slate-react';
import * as Y from 'yjs';

import { withYjs } from '@/application/slate-yjs';
import { withTestingYDoc } from '@/application/slate-yjs/__tests__/withTestingYjsEditor';
import { withYHistory } from '@/application/slate-yjs/plugins/withHistory';
import { createBlock, getBlock, getChildrenArray, updateBlockParent } from '@/application/slate-yjs/utils/yjs';
import { BlockType, CollabOrigin, YjsEditorKey } from '@/application/types';
import { EditorContextState } from '@/components/editor/EditorContext';

import { runButtonActions } from '../button-runner';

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
