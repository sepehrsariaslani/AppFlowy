import { Edge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge';

import { YjsEditor } from '@/application/slate-yjs';
import { moveSiblingRange, SiblingMove } from '@/application/slate-yjs/utils/move-sibling-range';
import { canProjectSiblingMove } from '@/application/slate-yjs/utils/reconcile-child-order';
import { getBlock, getChildrenArray } from '@/application/slate-yjs/utils/yjs';
import { YjsEditorKey } from '@/application/types';
import { resolveSiblingSelection, runStructuralEdit } from '@/components/editor/utils/structural-selection';
import { Log } from '@/utils/log';

export type BlockDragSnapshot = {
  owner: YjsEditor;
  root: YjsEditor['sharedRoot'];
  ids: string[];
  signature: string;
};

/** Drag-start snapshot: a stale range, another document, or a partial
 * selection must never silently become a single-block move. */
export function captureBlockDrag(editor: YjsEditor, ids: string[]): BlockDragSnapshot | null {
  const resolved = resolveSiblingSelection(editor, ids);
  return resolved ? {
    owner: editor, root: editor.sharedRoot, ids: resolved.ids, signature: resolved.signature,
  } : null;
}

export function handleBlockDrop({
  editor, sourceBlockId, targetBlockId, edge, snapshot,
}: {
  editor: YjsEditor;
  sourceBlockId: string;
  targetBlockId: string;
  edge: Edge;
  snapshot?: BlockDragSnapshot;
}): boolean {
  try {
    if (edge !== 'top' && edge !== 'bottom') return false;
    if (snapshot && (snapshot.owner !== editor || snapshot.root !== editor.sharedRoot ||
        !snapshot.ids.includes(sourceBlockId))) return false;
    const ids = snapshot?.ids ?? [sourceBlockId];
    return runStructuralEdit(editor, () => {
      const source = resolveSiblingSelection(editor, ids);
      const target = resolveSiblingSelection(editor, [targetBlockId]);
      if (!source || !target || source.ids.includes(targetBlockId) ||
          (snapshot && source.signature !== snapshot.signature)) return false;
      const request: SiblingMove = {
        sourceIds: source.ids, sourceParentId: source.parentId, sourceIndex: source.index,
        targetId: targetBlockId, edge,
      };
      if (!canProjectSiblingMove(editor, request)) return false;
      return moveSiblingRange(editor.sharedRoot, request);
    });
  } catch (error) {
    Log.warn('Block move refused', error);
    return false;
  }
}

/** The block menu uses the same move engine as drag. Boundary actions have
 * no target and must be disabled rather than causing an unrelated move. */
export function adjacentSiblingTarget(editor: YjsEditor, ids: string[], down: boolean): string | undefined {
  const resolved = resolveSiblingSelection(editor, ids);
  if (!resolved) return;
  const parent = getBlock(resolved.parentId, editor.sharedRoot);
  const children = parent && getChildrenArray(parent.get(YjsEditorKey.block_children), editor.sharedRoot);
  const index = down ? resolved.index + resolved.ids.length : resolved.index - 1;
  if (!children || index < 0 || index >= children.length) return;
  const target = children.get(index);
  return resolveSiblingSelection(editor, [target]) ? target : undefined;
}

export function moveSelectionOneSlot(editor: YjsEditor, ids: string[], down: boolean): boolean {
  const snapshot = captureBlockDrag(editor, ids);
  const target = adjacentSiblingTarget(editor, ids, down);
  if (!snapshot || !target) return false;
  return handleBlockDrop({
    editor, sourceBlockId: snapshot.ids[0], targetBlockId: target,
    edge: down ? 'bottom' : 'top', snapshot,
  });
}
