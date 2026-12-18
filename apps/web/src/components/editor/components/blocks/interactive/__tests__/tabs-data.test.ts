import { createEditor } from 'slate';
import { withReact } from 'slate-react';
import * as Y from 'yjs';

import { withYjs } from '@/application/slate-yjs';
import { CustomEditor } from '@/application/slate-yjs/command';
import { withTestingYDoc } from '@/application/slate-yjs/__tests__/withTestingYjsEditor';
import { withYHistory } from '@/application/slate-yjs/plugins/withHistory';
import { yDocToSlateContent } from '@/application/slate-yjs/utils/convert';
import { canProjectSiblingMove } from '@/application/slate-yjs/utils/reconcile-child-order';
import { createBlock, getBlock, getChildrenArray, getText, updateBlockParent } from '@/application/slate-yjs/utils/yjs';
import { BlockType, CollabOrigin, YjsEditorKey } from '@/application/types';
import { handleBlockDrop } from '@/components/editor/components/drag-drop/handleBlockDrop';
import { resolveSiblingSelection, runStructuralEdit } from '@/components/editor/utils/structural-selection';

import { addTab, initializeTabs, removeTab } from '../tabs-data';

function setup(type: BlockType = BlockType.TabsBlock) {
  const doc = withTestingYDoc('page');
  const root = doc.getMap(YjsEditorKey.data_section);
  const tabGroup = createBlock(root, { ty: type, data: {} });

  updateBlockParent(root, tabGroup, getBlock('page', root), 0);
  const id = tabGroup.get(YjsEditorKey.block_id);
  const editor = withReact(withYHistory(withYjs(createEditor(), doc, { readOnly: false, localOrigin: CollabOrigin.Local })));

  editor.connect();
  return { doc, root, id, editor, dispose() { editor.disconnect(); editor.undoManager.destroy(); doc.destroy(); } };
}

it('persists editable tab children in Yjs and supports undo, redo and deletion', () => {
  const f = setup();

  try {
    const first = addTab(f.editor, f.id, 'تب یک');
    const second = addTab(f.editor, f.id, 'تب دو');

    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    const group = getBlock(f.id, f.root);
    const children = getChildrenArray(group.get(YjsEditorKey.block_children), f.root);

    expect(children.toArray()).toEqual([first, second]);
    const tab = getBlock(first!, f.root);

    expect(getChildrenArray(tab.get(YjsEditorKey.block_children), f.root).length).toBe(1);
    expect(f.editor.children).toEqual(yDocToSlateContent(f.doc)?.children);
    expect(removeTab(f.editor, f.id, second!)).toBe(true);
    expect(children.toArray()).toEqual([first]);
    f.editor.undo();
    expect(children.toArray()).toEqual([first, second]);
    f.editor.redo();
    expect(children.toArray()).toEqual([first]);
    expect(removeTab(f.editor, f.id, first!)).toBe(false);
  } finally { f.dispose(); }
});

it('refuses writes to locked or read-only tab groups', () => {
  const f = setup();

  try {
    const before = Y.encodeStateAsUpdate(f.doc);

    f.editor.isElementReadOnly = () => true;
    expect(addTab(f.editor, f.id, 'تب')).toBeUndefined();
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    f.editor.readOnly = true;
    expect(addTab(f.editor, f.id, 'تب')).toBeUndefined();
  } finally { f.dispose(); }
});

it('preserves converted text and nested blocks inside the first tab', () => {
  const f = setup(BlockType.Paragraph);

  try {
    runStructuralEdit(f.editor, () => f.doc.transact(() => {
      const source = getBlock(f.id, f.root);

      getText(source.get(YjsEditorKey.block_external_id), f.root).insert(0, 'متن اصلی');
      const child = createBlock(f.root, { ty: BlockType.Paragraph, data: {} });

      updateBlockParent(f.root, child, source, 0);
      getText(child.get(YjsEditorKey.block_external_id), f.root).insert(0, 'زیرمحتوا');
    }, CollabOrigin.LocalManual));
    const groupId = CustomEditor.turnToBlock(f.editor, f.id, BlockType.TabsBlock, {})!;

    initializeTabs(f.editor, groupId, ['اول', 'دوم']);
    const group = getBlock(groupId, f.root);
    const tabs = getChildrenArray(group.get(YjsEditorKey.block_children), f.root).toArray();

    expect(tabs).toHaveLength(2);
    const first = getBlock(tabs[0], f.root);
    const contents = getChildrenArray(first.get(YjsEditorKey.block_children), f.root).toArray();
    const texts = contents.map(id => getText(getBlock(id, f.root).get(YjsEditorKey.block_external_id), f.root).toString());

    expect(texts).toEqual(['زیرمحتوا', 'متن اصلی']);
    expect(f.editor.children).toEqual(yDocToSlateContent(f.doc)?.children);
    f.editor.undo();
    f.editor.redo();
    expect(getChildrenArray(first.get(YjsEditorKey.block_children), f.root).toArray()).toEqual(contents);
  } finally { f.dispose(); }
});

it('initializes tabs immediately after converting a paragraph and moves blocks between tabs', () => {
  const f = setup(BlockType.Paragraph);

  try {
    const group = CustomEditor.turnToBlock(f.editor, f.id, BlockType.TabsBlock, {})!;
    const first = addTab(f.editor, group, 'اول')!;
    const second = addTab(f.editor, group, 'دوم')!;

    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    const firstBlock = getBlock(first, f.root);
    const secondBlock = getBlock(second, f.root);
    const firstChildren = getChildrenArray(firstBlock.get(YjsEditorKey.block_children), f.root);
    const secondChildren = getChildrenArray(secondBlock.get(YjsEditorKey.block_children), f.root);
    const moving = firstChildren.get(0);
    const target = secondChildren.get(0);
    let extraId = '';

    runStructuralEdit(f.editor, () => f.doc.transact(() => {
      const extra = createBlock(f.root, { ty: BlockType.Paragraph, data: {} });

      extraId = extra.get(YjsEditorKey.block_id);
      updateBlockParent(f.root, extra, firstBlock, 1);
    }, CollabOrigin.LocalManual));
    const source = resolveSiblingSelection(f.editor, [moving]);

    expect(source).not.toBeNull();
    expect(resolveSiblingSelection(f.editor, [target])).not.toBeNull();
    expect(canProjectSiblingMove(f.editor, { sourceIds: [moving], sourceParentId: first, sourceIndex: 0, targetId: target, edge: 'top' })).toBe(true);
    expect(handleBlockDrop({ editor: f.editor, sourceBlockId: moving, targetBlockId: target, edge: 'top' })).toBe(true);
    expect(firstChildren.length).toBe(1);
    expect(secondChildren.toArray()).toEqual([moving, target]);
    expect(handleBlockDrop({ editor: f.editor, sourceBlockId: extraId, targetBlockId: target, edge: 'bottom' })).toBe(false);
  } finally { f.dispose(); }
});
