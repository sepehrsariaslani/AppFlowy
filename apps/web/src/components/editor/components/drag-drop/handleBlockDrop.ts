import { Edge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge';

import { YjsEditor } from '@/application/slate-yjs';
import { moveSiblingRange, SiblingMove } from '@/application/slate-yjs/utils/move-sibling-range';
import { canProjectSiblingMove } from '@/application/slate-yjs/utils/reconcile-child-order';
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
