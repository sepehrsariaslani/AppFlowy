import { Editor, Element, Node, Path, Transforms } from 'slate';

import type { YjsEditor } from '@/application/slate-yjs';
import { findSlateEntryByBlockId } from '@/application/slate-yjs/utils/editor';
import { generateBlockId } from '@/application/slate-yjs/utils/yjs';
import { BlockType, YjsEditorKey } from '@/application/types';

function headingLevel(node: Node): number | undefined {
  if (!Element.isElement(node) || (node.type !== BlockType.HeadingBlock && node.type !== BlockType.ToggleListBlock)) {
    return undefined;
  }

  const level = (node.data as { level?: unknown } | undefined)?.level;

  return typeof level === 'number' && Number.isInteger(level) && level >= 1 && level <= 6 ? level : undefined;
}

function childrenAt(editor: YjsEditor, path: Path): Node[] {
  if (path.length === 0) return editor.children;

  const parent = Node.get(editor, path);

  return Element.isElement(parent) ? parent.children : [];
}

/** Add a real heading beneath a page root or after a branch's current subtree. */
export function addPageMindMapBranch(editor: YjsEditor, parentBlockId?: string, parentLevel = 0): string | undefined {
  if (editor.readOnly || parentLevel >= 6) return undefined;

  let parentPath: Path = [];
  let insertionIndex: number;
  const level = parentLevel + 1;

  if (parentBlockId) {
    const parentEntry = findSlateEntryByBlockId(editor, parentBlockId);

    if (!parentEntry || headingLevel(parentEntry[0]) === undefined) return undefined;
    parentPath = Path.parent(parentEntry[1]);
    const siblings = childrenAt(editor, parentPath);
    insertionIndex = siblings.length;

    for (let index = parentEntry[1][parentEntry[1].length - 1] + 1; index < siblings.length; index += 1) {
      const siblingLevel = headingLevel(siblings[index]);

      if (siblingLevel !== undefined && siblingLevel <= parentLevel) {
        insertionIndex = index;
        break;
      }
    }
  } else {
    insertionIndex = editor.children.length;
  }

  const blockId = generateBlockId();
  const textId = generateBlockId();
  const insertPath = [...parentPath, insertionIndex];

  Transforms.insertNodes(
    editor,
    {
      blockId,
      type: BlockType.HeadingBlock,
      data: { level },
      children: [{ type: YjsEditorKey.text, textId, children: [{ text: '' }] }],
    } as Element,
    { at: insertPath }
  );
  Transforms.select(editor, Editor.start(editor, insertPath));

  return blockId;
}
