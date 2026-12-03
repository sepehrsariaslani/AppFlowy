import { Editor, Element, Node, NodeEntry, Path, Point, Text } from 'slate';

import { YjsEditor } from '@/application/slate-yjs';
import { getBlockEntry } from '@/application/slate-yjs/utils/editor';
import { getBlock, getChildrenArray } from '@/application/slate-yjs/utils/yjs';
import { BlockType, YjsEditorKey } from '@/application/types';
import { editorCanWrite, writableBlockPath } from './structural-selection';

const mergeTypes = new Set<BlockType>([
  BlockType.Paragraph, BlockType.HeadingBlock, BlockType.BulletedListBlock,
  BlockType.NumberedListBlock, BlockType.TodoListBlock, BlockType.ToggleListBlock,
  BlockType.QuoteBlock, BlockType.CalloutBlock,
]);

function leaf(node: Element) {
  const wrapper = node.children[0];
  return mergeTypes.has(node.type as BlockType) && node.children.length === 1 &&
    Element.isElement(wrapper) && wrapper.type === YjsEditorKey.text &&
    wrapper.children.every(Text.isText);
}

/** Match the exact neighbor used by the legacy merge commands. Automatic
 * deletion cannot cross a container or consume a subtree / embed. */
export function canDeleteBoundary(editor: YjsEditor, point: Point, direction: 'backward' | 'forward'): boolean {
  if (!editorCanWrite(editor) || editor.firstBody) return false;
  try {
    const current = getBlockEntry(editor, point);
    if (!current || !leaf(current[0]) || !writableBlockPath(editor, current)) return false;
    const [node, path] = current;
    const root = editor.sharedRoot;
    const block = getBlock(node.blockId!, root);
    if (!block) return false;
    const parentId = block.get(YjsEditorKey.block_parent);
    const parent = getBlock(parentId, root);
    const children = parent && getChildrenArray(parent.get(YjsEditorKey.block_children), root);
    const siblings = children?.toArray() ?? [];
    const index = siblings.indexOf(node.blockId!);
    if (!parent || index < 0 || new Set(siblings).size !== siblings.length) return false;

    // The old Backspace command can lift a final nested child with a new ID.
    // Leave that operation to explicit structural controls until stable lift exists.
    if (direction === 'backward' && path.length > 1 &&
        ![BlockType.ColumnBlock, BlockType.SimpleTableCellBlock].includes(parent.get(YjsEditorKey.block_type)) &&
        index === siblings.length - 1) return false;

    // Top-level non-paragraph Backspace converts the block, not its neighbor.
    if (direction === 'backward' && path.length === 1 && node.type !== BlockType.Paragraph) return true;

    let neighbor: NodeEntry<Element> | undefined;
    if (direction === 'forward') {
      const next = Editor.after(editor, point);
      if (next) neighbor = getBlockEntry(editor, next);
    } else {
      const previous = Editor.previous(editor, {
        at: point,
        match: (n) => Element.isElement(n) && n.textId !== undefined,
        voids: true,
      });
      if (previous) neighbor = getBlockEntry(editor, Editor.end(editor, previous[1]));
    }
    if (!neighbor || !leaf(neighbor[0]) || !writableBlockPath(editor, neighbor)) return false;
    const [other, otherPath] = neighbor;
    if (!Path.equals(Path.parent(path), Path.parent(otherPath))) return false;
    const step = direction === 'forward' ? 1 : -1;
    if (otherPath[otherPath.length - 1] !== path[path.length - 1] + step ||
        siblings[index + step] !== other.blockId) return false;
    const otherBlock = getBlock(other.blockId!, root);
    return !!otherBlock && otherBlock.get(YjsEditorKey.block_parent) === parentId &&
      Node.get(editor, otherPath) === other;
  } catch {
    return false;
  }
}
