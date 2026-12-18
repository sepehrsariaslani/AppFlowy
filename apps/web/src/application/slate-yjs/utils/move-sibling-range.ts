import { getBlock, getChildrenArray, getPageId } from '@/application/slate-yjs/utils/yjs';
import { BlockType, CollabOrigin, YjsEditorKey, YSharedRoot } from '@/application/types';

// Structural table/meeting internals have their own ordering invariants.
// A whole table or meeting can move as one subtree, not its internal rows.
const allowedParents = new Set<BlockType>([
  BlockType.Page, BlockType.Paragraph, BlockType.ToggleListBlock,
  BlockType.TodoListBlock, BlockType.BulletedListBlock, BlockType.NumberedListBlock,
  BlockType.QuoteBlock, BlockType.CalloutBlock, BlockType.ColumnBlock, BlockType.TabBlock,
]);

export type SiblingMove = {
  sourceIds: string[];
  sourceParentId: string;
  sourceIndex: number;
  targetId: string;
  edge: 'top' | 'bottom';
};

/** One local transaction only changes parent pointers and child relations.
 * IDs, Y.Text, block maps and subtrees remain the very same objects.
 * No document-wide duplicate/delete, and no server acknowledgement implied. */
export function moveSiblingRange(root: YSharedRoot, request: SiblingMove): boolean {
  const { sourceIds, sourceParentId, sourceIndex, targetId, edge } = request;
  if (!root.doc || !sourceIds.length || new Set(sourceIds).size !== sourceIds.length ||
      sourceIds.includes(targetId) || !Number.isInteger(sourceIndex) || sourceIndex < 0 ||
      (edge !== 'top' && edge !== 'bottom')) return false;

  const sourceParent = getBlock(sourceParentId, root);
  const target = getBlock(targetId, root);
  const targetParentId = target?.get(YjsEditorKey.block_parent);
  const targetParent = targetParentId && getBlock(targetParentId, root);
  if (!sourceParent || !targetParent || !targetParentId ||
      !allowedParents.has(sourceParent.get(YjsEditorKey.block_type) as BlockType) ||
      !allowedParents.has(targetParent.get(YjsEditorKey.block_type) as BlockType)) return false;

  const sourceChildren = getChildrenArray(sourceParent.get(YjsEditorKey.block_children), root);
  const targetChildren = getChildrenArray(targetParent.get(YjsEditorKey.block_children), root);
  if (!sourceChildren || !targetChildren) return false;
  const before = sourceChildren.toArray();
  const destination = targetChildren.toArray();
  if (new Set(before).size !== before.length || new Set(destination).size !== destination.length ||
      sourceIds.some((id, i) => before[sourceIndex + i] !== id)) return false;
  const blocks = sourceIds.map((id) => getBlock(id, root));
  if (blocks.some((block) => !block || block.get(YjsEditorKey.block_parent) !== sourceParentId ||
      block.get(YjsEditorKey.block_type) === BlockType.TabBlock)) return false;
  const targetIndex = destination.indexOf(targetId);
  if (targetIndex < 0) return false;
  const sameParent = sourceParentId === targetParentId;
  if (sameParent !== (sourceChildren === targetChildren)) return false;

  // Reject cycles (including corrupt existing parent chains).
  const selected = new Set(sourceIds);
  const seen = new Set<string>();
  let cursor: string | undefined = targetParentId;
  while (cursor) {
    if (selected.has(cursor) || seen.has(cursor)) return false;
    seen.add(cursor);
    if (cursor === getPageId(root)) break;
    const block = getBlock(cursor, root);
    if (!block) return false;
    cursor = block.get(YjsEditorKey.block_parent);
  }
  if (cursor !== getPageId(root)) return false;

  // Do not empty a layout column or the page, or duplicate an ID in a
  // different destination relation. Ordinary text containers keep their text.
  if (!sameParent && (([BlockType.ColumnBlock, BlockType.TabBlock].includes(sourceParent.get(YjsEditorKey.block_type)) ||
      sourceParent.get(YjsEditorKey.block_type) === BlockType.Page) && before.length === sourceIds.length ||
      destination.some((id) => selected.has(id)))) return false;

  const slot = targetIndex + (edge === 'bottom' ? 1 : 0);
  const insertAt = sameParent && slot > sourceIndex ? slot - sourceIds.length : slot;
  if (sameParent && insertAt === sourceIndex) return false;
  if (insertAt < 0 || insertAt > destination.length - (sameParent ? sourceIds.length : 0)) return false;

  root.doc.transact(() => {
    sourceChildren.delete(sourceIndex, sourceIds.length);
    targetChildren.insert(insertAt, sourceIds);
    if (!sameParent) blocks.forEach((block) => block.set(YjsEditorKey.block_parent, targetParentId));
  }, CollabOrigin.LocalManual);
  return true;
}
