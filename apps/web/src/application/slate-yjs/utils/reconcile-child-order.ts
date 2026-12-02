import { createEditor, Editor, Element, Node, Path, MoveNodeOperation } from 'slate';

import { YjsEditor } from '@/application/slate-yjs';
import { yDataToSlateContent } from '@/application/slate-yjs/utils/convert';
import { getBlock, getChildrenArray, getPageId } from '@/application/slate-yjs/utils/yjs';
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
 * Only reorder an existing set of rendered IDs; add/delete transactions
 * stay on the existing block-map bridge. Never rebuild or replace live text. */
export function reconcileChildOrder(editor: YjsEditor): boolean {
  try {
    if (!validRelations(editor)) {
      Log.warn('Ignoring inconsistent Yjs child relations');
      return false;
    }
    const desiredRoot = yDataToSlateContent(editor.sharedRoot);
    if (!desiredRoot) return false;
    const desired = locations(desiredRoot);
    const existing = locations(editor);
    const existingIds = new Set(existing.map((loc) => loc.id));
    if (existingIds.size !== existing.length || desired.length !== existing.length ||
        new Set(desired.map((loc) => loc.id)).size !== desired.length ||
        desired.some((loc) => !existingIds.has(loc.id))) return false;
    if (sameLocations(existing, desired)) return false;

    const simulation = createEditor();
    simulation.children = editor.children;
    Editor.setNormalizing(simulation, false);
    const moves: MoveNodeOperation[] = [];

    // Traverse desired parent-first order. A parent moved before its children
    // carries the entire subtree. Later siblings move into their final slots.
    for (const { id, path } of desired) {
      const current = locations(simulation).find((loc) => loc.id === id);
      if (!current) return false;
      if (Path.equals(current.path, path)) continue;
      if (Path.isAncestor(current.path, path) || !Node.has(simulation, Path.parent(path))) return false;
      const operation: MoveNodeOperation = { type: 'move_node', path: current.path, newPath: path };
      simulation.apply(operation);
      moves.push(operation);
      const placed = Node.has(simulation, path) && Node.get(simulation, path);
      if (!Element.isElement(placed) || placed.blockId !== id) return false;
    }
    if (!sameLocations(locations(simulation), desired)) return false;

    Editor.withoutNormalizing(editor, () => {
      moves.forEach((operation) => editor.apply(operation));
    });
    return moves.length > 0;
  } catch (error) {
    Log.warn('Unable to reconcile Yjs child order safely', error);
    return false;
  }
}
