import { createEditor, Editor, Element, Node, Path, MoveNodeOperation } from 'slate';

import { YjsEditor } from '@/application/slate-yjs';
import { yDataToSlateContent } from '@/application/slate-yjs/utils/convert';
import { getBlock, getChildrenArray, getPageId } from '@/application/slate-yjs/utils/yjs';
import type { SiblingMove } from '@/application/slate-yjs/utils/move-sibling-range';
import { YjsEditorKey } from '@/application/types';
import { Log } from '@/utils/log';

/** Validate the reachable Yjs relation graph before recursive conversion.
 * Concurrent moves can create duplicate relations; never project an invalid
 * graph as duplicated Slate blocks or recursively walk a cycle. */
function validRelations(editor: YjsEditor) {
  const root = editor.sharedRoot;
  const pending = [getPageId(root)];
  const seen = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (seen.has(id)) return false;
    seen.add(id);
    const block = getBlock(id, root);
    if (!block) return false;
    const children = getChildrenArray(block.get(YjsEditorKey.block_children), root);
    if (!children) return false;
    for (const childId of children.toArray()) {
      if (getBlock(childId, root)?.get(YjsEditorKey.block_parent) !== id) return false;
      pending.push(childId);
    }
  }
  return true;
}

type BlockLocation = { id: string; path: Path };
function locations(root: Node): BlockLocation[] {
  return Array.from(Node.elements(root)).flatMap(([node, path]) =>
    node.blockId && path.length ? [{ id: node.blockId, path }] : []);
}

function sameLocations(a: BlockLocation[], b: BlockLocation[]) {
  return a.length === b.length && a.every((loc, i) =>
    loc.id === b[i].id && Path.equals(loc.path, b[i].path));
}

/** Preflight every move against a disposable Slate editor. Use the actual
 * pinned Slate move_node semantics, not hand-written path arithmetic.
 * Only reorder an existing set of rendered IDs; never rebuild live text. */
function planMoves(editor: YjsEditor, desiredRoot: Element): MoveNodeOperation[] | null {
  const desired = locations(desiredRoot);
  const existing = locations(editor);
  const existingIds = new Set(existing.map((loc) => loc.id));
  if (existingIds.size !== existing.length || desired.length !== existing.length ||
      new Set(desired.map((loc) => loc.id)).size !== desired.length ||
      desired.some((loc) => !existingIds.has(loc.id))) return null;
  if (sameLocations(existing, desired)) return [];

  const simulation = createEditor();
  simulation.children = editor.children;
  Editor.setNormalizing(simulation, false);
  const moves: MoveNodeOperation[] = [];

  // Traverse desired parent-first order. A parent moved before its children
  // carries the entire subtree. Later siblings move into their final slots.
  for (const { id, path } of desired) {
    const current = locations(simulation).find((loc) => loc.id === id);
    if (!current) return null;
    if (Path.equals(current.path, path)) continue;
    if (Path.isAncestor(current.path, path) || !Node.has(simulation, Path.parent(path))) return null;
    const operation: MoveNodeOperation = { type: 'move_node', path: current.path, newPath: path };
    simulation.apply(operation);
    moves.push(operation);
    const placed = Node.has(simulation, path) && Node.get(simulation, path);
    if (!Element.isElement(placed) || placed.blockId !== id) return null;
  }
  return sameLocations(locations(simulation), desired) ? moves : null;
}

/** Validate the current graph and simulate the desired rendered structure
 * BEFORE touching live Yjs. Only the freshly converted projection is
 * rearranged; existing Slate and Yjs objects are not mutated. */
export function canProjectSiblingMove(editor: YjsEditor, request: SiblingMove): boolean {
  try {
    if (!validRelations(editor)) return false;
    const desiredRoot = yDataToSlateContent(editor.sharedRoot);
    if (!desiredRoot || !sameLocations(locations(editor), locations(desiredRoot))) return false;

    const sourceParent = request.sourceParentId === desiredRoot.blockId ? desiredRoot :
      Array.from(Node.elements(desiredRoot)).find(([node]) => node.blockId === request.sourceParentId)?.[0];
    const targetLocation = locations(desiredRoot).find(({ id }) => id === request.targetId);
    if (!sourceParent || !targetLocation) return false;
    const targetParent = Node.get(desiredRoot, Path.parent(targetLocation.path));
    if (!Element.isElement(targetParent)) return false;
    const selected = new Set(request.sourceIds);
    const moving = sourceParent.children.filter((node) =>
      Element.isElement(node) && node.blockId && selected.has(node.blockId));
    if (moving.length !== request.sourceIds.length ||
        moving.some((node, i) => !Element.isElement(node) || node.blockId !== request.sourceIds[i])) return false;

    sourceParent.children = sourceParent.children.filter((node) =>
      !Element.isElement(node) || !node.blockId || !selected.has(node.blockId));
    const targetIndex = targetParent.children.findIndex((node) =>
      Element.isElement(node) && node.blockId === request.targetId);
    if (targetIndex < 0) return false;
    const slot = targetIndex + (request.edge === 'bottom' ? 1 : 0);
    targetParent.children = [
      ...targetParent.children.slice(0, slot), ...moving, ...targetParent.children.slice(slot),
    ];
    // A cyclic destination would be disconnected from the root after removal.
    // Avoid recursive traversal of any detached cyclic object.
    if (!locations(desiredRoot).some(({ id }) => id === request.sourceIds[0])) return false;
    const moves = planMoves(editor, desiredRoot);
    return moves !== null && moves.length > 0;
  } catch (error) {
    Log.warn('Move projection preflight refused', error);
    return false;
  }
}

export function reconcileChildOrder(editor: YjsEditor): boolean {
  try {
    if (!validRelations(editor)) {
      Log.warn('Ignoring inconsistent Yjs child relations');
      return false;
    }
    const desiredRoot = yDataToSlateContent(editor.sharedRoot);
    if (!desiredRoot) return false;
    const moves = planMoves(editor, desiredRoot);
    if (!moves?.length) return false;

    Editor.withoutNormalizing(editor, () => {
      moves.forEach((operation) => editor.apply(operation));
    });
    return moves.length > 0;
  } catch (error) {
    Log.warn('Unable to reconcile Yjs child order safely', error);
    return false;
  }
}
