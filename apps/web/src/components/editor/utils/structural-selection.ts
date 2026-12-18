import { t } from 'i18next';
import { Element, Node, NodeEntry, Path, Range, Text } from 'slate';

import { YjsEditor } from '@/application/slate-yjs';
import { YHistoryEditor } from '@/application/slate-yjs/plugins/withHistory';
import { slateContentInsertToYData } from '@/application/slate-yjs/utils/convert';
import { findSlateEntryByBlockId, getBlockEntry } from '@/application/slate-yjs/utils/editor';
import { assertDocExists, deleteBlock, getBlock, getChildrenArray, turnToBlock } from '@/application/slate-yjs/utils/yjs';
import { BlockData, BlockType, CollabOrigin, YjsEditorKey } from '@/application/types';
import { notify } from '@/components/_shared/notify';

const textTypes = new Set<BlockType>([
  BlockType.Paragraph, BlockType.HeadingBlock, BlockType.BulletedListBlock,
  BlockType.NumberedListBlock, BlockType.TodoListBlock, BlockType.ToggleListBlock,
  BlockType.QuoteBlock, BlockType.CalloutBlock, BlockType.CodeBlock,
]);
const structuralTypes = new Set<BlockType>([
  BlockType.Page, BlockType.ColumnBlock, BlockType.ColumnsBlock, BlockType.TabBlock,
  BlockType.TableCell, BlockType.SimpleTableCellBlock, BlockType.SimpleTableRowBlock,
]);

export function warnUnsafeSelection() {
  notify.error(t('blockActions.unsafeSelection'));
}

export function editorCanWrite(editor: YjsEditor) {
  return YjsEditor.connected(editor) && !editor.readOnly &&
    (!editor.firstBody || editor.firstBody.allowSlateMutation());
}

/** Read-only ancestor checks are required even when the immediate leaf is editable. */
export function writableBlockPath(editor: YjsEditor, entry: NodeEntry<Element>) {
  if (!editorCanWrite(editor)) return false;
  const [node, path] = entry;
  if (editor.isElementReadOnly(node)) return false;

  for (let depth = 1; depth < path.length; depth++) {
    const ancestor = Node.get(editor, path.slice(0, depth));
    if (Element.isElement(ancestor) && ancestor.blockId && editor.isElementReadOnly(ancestor)) return false;
  }
  return true;
}

function isTextLeaf(node: Element) {
  const wrapper = node.children[0];
  return textTypes.has(node.type as BlockType) &&
    node.children.length === 1 && Element.isElement(wrapper) &&
    wrapper.type === YjsEditorKey.text && wrapper.children.every(Text.isText);
}

/** Text replacement is limited to one block or contiguous leaf siblings.
 * A full-block menu selection has a separate, subtree-aware contract. */
export function canReplaceTextRange(editor: YjsEditor, range = editor.selection): boolean {
  if (!range || !editorCanWrite(editor)) return false;
  try {
    const [start, end] = Range.edges(range);
    const first = getBlockEntry(editor, start);
    const last = getBlockEntry(editor, end);
    if (!first || !last || !writableBlockPath(editor, first) || !writableBlockPath(editor, last)) return false;
    if (Path.equals(first[1], last[1])) return true;
    if (!Path.equals(Path.parent(first[1]), Path.parent(last[1]))) return false;

    const parentPath = Path.parent(first[1]);
    const firstIndex = first[1][first[1].length - 1];
    const lastIndex = last[1][last[1].length - 1];
    for (let i = firstIndex; i <= lastIndex; i++) {
      const path = [...parentPath, i];
      const node = Node.get(editor, path);
      if (!Element.isElement(node) || !node.blockId || !isTextLeaf(node) ||
          node.type === BlockType.CodeBlock || !writableBlockPath(editor, [node, path])) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function guardTextRange(editor: YjsEditor, range = editor.selection) {
  if (!editorCanWrite(editor)) return false;
  if (canReplaceTextRange(editor, range)) return true;
  warnUnsafeSelection();
  return false;
}

type SiblingSelection = {
  ids: string[];
  entries: NodeEntry<Element>[];
  parentId: string;
  index: number;
  signature: string;
};

function writableSubtree(editor: YjsEditor, entry: NodeEntry<Element>) {
  if (!writableBlockPath(editor, entry)) return false;
  for (const [child] of Node.elements(entry[0])) {
    if (child.blockId && editor.isElementReadOnly(child)) return false;
  }
  return true;
}

/** Resolve every requested ID, then check contiguous siblings in both models.
 * Missing, duplicated, disjoint or ancestor/descendant IDs fail closed. */
export function resolveSiblingSelection(editor: YjsEditor, ids: string[]): SiblingSelection | null {
  if (!editorCanWrite(editor) || editor.firstBody || !ids.length || new Set(ids).size !== ids.length) return null;
  try {
    const entries = ids.map((id) => findSlateEntryByBlockId(editor, id));
    if (entries.some((entry) => !entry)) return null;
    const sorted = (entries as NodeEntry<Element>[]).sort((a, b) => Path.compare(a[1], b[1]));
    const [first, firstPath] = sorted[0];
    const parentPath = Path.parent(firstPath);
    const firstIndex = firstPath[firstPath.length - 1];
    if (sorted.some(([node, path], i) => structuralTypes.has(node.type as BlockType) ||
        !Path.equals(Path.parent(path), parentPath) ||
        path[path.length - 1] !== firstIndex + i ||
        !writableSubtree(editor, [node, path]))) return null;

    const root = editor.sharedRoot;
    const parentId = getBlock(first.blockId!, root)?.get(YjsEditorKey.block_parent);
    const parent = parentId && getBlock(parentId, root);
    const children = parent && getChildrenArray(parent.get(YjsEditorKey.block_children), root);
    if (!parentId || !children) return null;
    const sortedIds = sorted.map(([node]) => node.blockId!);
    const liveIds = children.toArray();
    const index = liveIds.indexOf(sortedIds[0]);
    if (index < 0 || sortedIds.some((id, i) => liveIds[index + i] !== id ||
        getBlock(id, root)?.get(YjsEditorKey.block_parent) !== parentId)) return null;
    return {
      ids: sortedIds, entries: sorted, parentId, index,
      signature: JSON.stringify(sorted.map(([node, path]) => [node, path])),
    };
  } catch {
    return null;
  }
}

const active = new WeakSet<YjsEditor>();

/** Nested calls share a history boundary. Direct structural group mutations
 * use a single Yjs transaction, rather than a timer-dependent series. */
export function runStructuralEdit<T>(editor: YjsEditor, edit: () => T): T {
  if (active.has(editor)) return edit();
  editor.flushLocalChanges();
  if (YHistoryEditor.isYHistoryEditor(editor)) editor.undoManager.stopCapturing();
  active.add(editor);
  try {
    const result = edit();
    editor.flushLocalChanges();
    return result;
  } finally {
    active.delete(editor);
    if (YHistoryEditor.isYHistoryEditor(editor)) editor.undoManager.stopCapturing();
  }
}

/** Full sibling deletion: remove selected subtrees only. Keep an empty
 * parent's editing slot alive by inserting the placeholder before deletion. */
export function deleteSiblingSelection(editor: YjsEditor, ids: string[]): boolean {
  const selection = resolveSiblingSelection(editor, ids);
  if (!selection) return false;
  const root = editor.sharedRoot;
  const parent = getBlock(selection.parentId, root);
  const parentType = parent?.get(YjsEditorKey.block_type);
  if (!parent || (parentType !== BlockType.Page && parentType !== BlockType.ColumnBlock && parentType !== BlockType.TabBlock &&
      !textTypes.has(parentType as BlockType))) return false;
  const children = getChildrenArray(parent.get(YjsEditorKey.block_children), root);
  if (!children) return false;
  let focusId: string | undefined = selection.index > 0 ? children.get(selection.index - 1) :
    selection.index + selection.ids.length < children.length ? children.get(selection.index + selection.ids.length) : undefined;

  return runStructuralEdit(editor, () => {
    const live = resolveSiblingSelection(editor, ids);
    if (!live || live.signature !== selection.signature) return false;
    const doc = assertDocExists(root);
    editor.deselect();
    doc.transact(() => {
      if (children.length === live.ids.length) {
        focusId = slateContentInsertToYData(live.parentId, 0, [{
          type: BlockType.Paragraph, data: {},
          children: [{ type: YjsEditorKey.text, children: [{ text: '' }] }],
        } as Element], doc)[0];
      }
      live.ids.forEach((id) => deleteBlock(root, id));
    }, CollabOrigin.LocalManual);
    const focus = focusId && findSlateEntryByBlockId(editor, focusId);
    if (focus) editor.select(editor.start(focus[1]));
    return true;
  });
}

/** Existing in-place leaf conversion. Do not lift children, erase a checked
 * todo or extend a toggle heading over unselected siblings. */
export function convertSiblingSelection(editor: YjsEditor, ids: string[], type: BlockType, data: BlockData): boolean {
  const selected = resolveSiblingSelection(editor, ids);
  if (!selected || !textTypes.has(type) ||
      (type === BlockType.ToggleListBlock && 'level' in data && data.level) ||
      selected.entries.some(([node]) => !isTextLeaf(node))) return false;
  const root = editor.sharedRoot;
  return runStructuralEdit(editor, () => {
    const live = resolveSiblingSelection(editor, ids);
    if (!live || live.signature !== selected.signature) return false;
    const doc = assertDocExists(root);
    doc.transact(() => {
      live.entries.forEach(([node]) => {
        if (node.type === type && (type !== BlockType.HeadingBlock ||
            (node.data as { level?: number }).level === (data as { level?: number }).level)) return;
        turnToBlock(root, getBlock(node.blockId!, root), type, data);
      });
    }, CollabOrigin.LocalManual);
    return true;
  });
}
