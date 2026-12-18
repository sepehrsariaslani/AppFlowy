import { Node } from 'slate';

import { YjsEditor } from '@/application/slate-yjs';
import { findSlateEntryByBlockId } from '@/application/slate-yjs/utils/editor';
import { assertDocExists, copyBlockText, createBlock, deleteBlock, getBlock, getChildrenArray, getText, updateBlockParent } from '@/application/slate-yjs/utils/yjs';
import { BlockType, CollabOrigin, YjsEditorKey } from '@/application/types';
import { runStructuralEdit, writableBlockPath } from '@/components/editor/utils/structural-selection';

import { canEditInteractiveBlock } from './block-data';

/** Preserve any content carried over from a converted block in the first tab. */
export function initializeTabs(editor: YjsEditor, parentId: string, labels: [string, string]) {
  if (!canEditInteractiveBlock(editor, parentId, BlockType.TabsBlock)) return;
  const root = editor.sharedRoot;
  const parent = getBlock(parentId, root);
  const children = parent && getChildrenArray(parent.get(YjsEditorKey.block_children), root);

  if (!parent || !children) return;
  const previous = children.toArray();

  if (previous.some(id => getBlock(id, root)?.get(YjsEditorKey.block_type) === BlockType.TabBlock)) return;
  const first = addTab(editor, parentId, labels[0]);

  if (!first) return;
  addTab(editor, parentId, labels[1]);
  const tab = getBlock(first, root);
  const tabChildren = tab && getChildrenArray(tab.get(YjsEditorKey.block_children), root);
  const paragraph = tabChildren && getBlock(tabChildren.get(0), root);

  if (!tab || !paragraph) return;
  const textId = parent.get(YjsEditorKey.block_external_id);
  const text = textId && getText(textId, root);

  runStructuralEdit(editor, () => assertDocExists(root).transact(() => {
    if (text?.length) {
      copyBlockText(root, parent, paragraph);
      text.delete(0, text.length);
    }

    if (previous.length) {
      children.delete(0, previous.length);
      previous.forEach((id, index) => {
        const block = getBlock(id, root);

        if (block) updateBlockParent(root, block, tab, index);
      });
    }
  }, CollabOrigin.LocalManual));
}

/** Insert a real tab and an editable paragraph in a shared-document transaction. */
export function addTab(editor: YjsEditor, parentId: string, label: string): string | undefined {
  if (!canEditInteractiveBlock(editor, parentId, BlockType.TabsBlock)) return;
  const root = editor.sharedRoot;
  const parent = getBlock(parentId, root);
  const children = parent && getChildrenArray(parent.get(YjsEditorKey.block_children), root);

  if (!parent || !children) return;
  const doc = assertDocExists(root);
  let id: string | undefined;

  runStructuralEdit(editor, () => doc.transact(() => {
    const tab = createBlock(root, { ty: BlockType.TabBlock, data: { label: label.slice(0, 120) } });

    id = tab.get(YjsEditorKey.block_id);
    updateBlockParent(root, tab, parent, children.length);
    const paragraph = createBlock(root, { ty: BlockType.Paragraph, data: {} });

    updateBlockParent(root, paragraph, tab, 0);
  }, CollabOrigin.LocalManual));
  return id;
}

export function removeTab(editor: YjsEditor, parentId: string, tabId: string): boolean {
  if (!canEditInteractiveBlock(editor, parentId, BlockType.TabsBlock) ||
      !canEditInteractiveBlock(editor, tabId, BlockType.TabBlock)) return false;
  const root = editor.sharedRoot;
  const parent = getBlock(parentId, root);
  const tab = getBlock(tabId, root);
  const children = parent && getChildrenArray(parent.get(YjsEditorKey.block_children), root);
  const entry = findSlateEntryByBlockId(editor, tabId);

  if (!tab || tab.get(YjsEditorKey.block_parent) !== parentId || !children || children.length < 2 ||
      !children.toArray().includes(tabId) || !entry || !writableBlockPath(editor, entry)) return false;
  for (const [child] of Node.elements(entry[0])) {
    if (child.blockId && editor.isElementReadOnly(child)) return false;
  }

  return runStructuralEdit(editor, () => {
    const doc = assertDocExists(root);

    doc.transact(() => deleteBlock(root, tabId), CollabOrigin.LocalManual);
    return true;
  });
}
