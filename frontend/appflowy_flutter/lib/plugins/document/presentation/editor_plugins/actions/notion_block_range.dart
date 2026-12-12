import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy_editor/appflowy_editor.dart' hide QuoteBlockKeys, quoteNode;

/// A block range is a contiguous run of siblings, including their subtrees.
/// A partial selection spanning different parents is never silently flattened.
List<Node> selectedSiblingBlocks(EditorState state, Node anchor) {
  if (state.isDisposed || anchor.path.isEmpty ||
      state.getNodeAtPath(anchor.path)?.id != anchor.id) {
    return [];
  }
  final selection = state.selection?.normalized;
  if (state.selectionType != SelectionType.block || selection == null ||
      !anchor.path.inSelection(selection)) {
    return [anchor];
  }

  final start = selection.start.path;
  final end = selection.end.path;
  if (start.isEmpty || end.isEmpty ||
      !start.parent.equals(end.parent) ||
      !anchor.path.parent.equals(start.parent)) {
    return [];
  }
  final parent = state.getNodeAtPath(start.parent);
  if (parent == null || start.last < 0 ||
      end.last >= parent.children.length || end.last < start.last) {
    return [];
  }
  return parent.children.sublist(start.last, end.last + 1);
}

/// Internal layout containers must remain attached to their own structure.
bool canMoveBlock(Node node) =>
    node.path.isNotEmpty &&
    node.type != SimpleColumnBlockKeys.type &&
    node.type != SimpleTableCellBlockKeys.type &&
    node.type != SimpleTableRowBlockKeys.type &&
    node.type != TableCellBlockKeys.type &&
    (!node.isInTable || node.type == SimpleTableBlockKeys.type);

bool isLiveSiblingRange(EditorState state, List<Node> nodes) {
  if (state.isDisposed || nodes.isEmpty || nodes.first.path.isEmpty) return false;
  final first = nodes.first.path;
  for (var i = 0; i < nodes.length; i++) {
    final node = nodes[i];
    final path = node.path;
    if (path.isEmpty || !path.parent.equals(first.parent) ||
        path.last != first.last + i ||
        state.getNodeAtPath(path)?.id != node.id) {
      return false;
    }
  }
  return true;
}

/// The destination is an insertion slot in the original document.
/// Never move a block into itself, a descendant, or a structural table cell.
bool canMoveSiblingBlocks(EditorState state, List<Node> nodes, Path destination) {
  if (!state.editable || !isLiveSiblingRange(state, nodes) ||
      destination.isEmpty || nodes.any((node) => !canMoveBlock(node))) {
    return false;
  }
  final parent = state.getNodeAtPath(destination.parent);
  if (parent == null || destination.last < 0 ||
      destination.last > parent.children.length ||
      parent.type == SimpleColumnsBlockKeys.type ||
      parent.type == SimpleTableBlockKeys.type ||
      parent.type == SimpleTableCellBlockKeys.type ||
      parent.type == SimpleTableRowBlockKeys.type ||
      parent.type == TableBlockKeys.type ||
      parent.type == TableCellBlockKeys.type || parent.isInTable) {
    return false;
  }
  final sourceParent = nodes.first.parent;
  // A regular sibling move may not leave a column without an editable child.
  // Column side-drop has its own placeholder-aware transaction builder.
  if (sourceParent?.type == SimpleColumnBlockKeys.type &&
      sourceParent!.children.length == nodes.length &&
      !nodes.first.path.parent.equals(destination.parent)) {
    return false;
  }
  for (final node in nodes) {
    if (node.path.isAncestorOf(destination)) return false;
  }
  final first = nodes.first.path;
  // Every slot within the range (including its end) is a no-op.
  if (first.parent.equals(destination.parent) &&
      destination.last >= first.last &&
      destination.last <= nodes.last.path.last + 1) {
    return false;
  }
  return true;
}

/// Follow the pinned editor's native moveNode semantics: delete then insert
/// the original nodes, not deep copies. Paths are transformed by Transaction.
Transaction? buildSiblingMove(
  EditorState state, List<Node> nodes, Path destination,
) {
  if (!canMoveSiblingBlocks(state, nodes, destination)) return null;
  final transaction = state.transaction
    ..deleteNodesAtPath(nodes.first.path, nodes.length)
    ..insertNodes(destination, nodes, deepCopy: false);
  final insert = transaction.operations.whereType<InsertOperation>().last;
  final start = insert.path;
  final end = start.nextNPath(nodes.length - 1);
  transaction
    ..customSelectionType = SelectionType.block
    ..afterSelection = Selection(
      start: Position(path: start),
      end: Position(path: end, offset: nodes.last.delta?.length ?? 1),
    );
  return transaction;
}

Path? adjacentSiblingSlot(List<Node> nodes, {required bool down}) {
  if (nodes.isEmpty || nodes.first.path.isEmpty) return null;
  final first = nodes.first;
  final last = nodes.last;
  if (down) return last.next == null ? null : last.path.next.next;
  return first.path.last == 0 ? null : first.path.previous;
}

/// Delete a complete sibling range without flattening any descendants.
/// A final placeholder keeps the parent editable.
Transaction? buildSiblingDeletion(EditorState state, List<Node> nodes) {
  if (!state.editable || !isLiveSiblingRange(state, nodes) ||
      nodes.any((node) => !canMoveBlock(node))) {
    return null;
  }
  final start = nodes.first.path;
  final parent = nodes.first.parent;
  if (parent == null) return null;
  final remaining = parent.children.length - nodes.length;
  final transaction = state.transaction
    ..deleteNodesAtPath(start, nodes.length);
  if (remaining == 0) {
    transaction.add(InsertOperation(start, [paragraphNode()]), transform: false);
    transaction.afterSelection = Selection.collapsed(Position(path: start));
  } else {
    final index = start.last.clamp(0, remaining - 1).toInt();
    transaction.afterSelection = Selection.collapsed(
      Position(path: start.parent.child(index)),
    );
  }
  return transaction;
}

/// Text containers whose children are rendered by the existing editor.
const notionNestableBlockTypes = <String>{
  ParagraphBlockKeys.type,
  BulletedListBlockKeys.type,
  NumberedListBlockKeys.type,
  QuoteBlockKeys.type,
  TodoListBlockKeys.type,
  ToggleListBlockKeys.type,
};

/// Indent a contiguous sibling range below its previous sibling. Outdent
/// immediately after its parent; do not flatten columns or table structures.
/// The original nodes and their subtrees move together, retaining IDs.
Path? notionNestingSlot(EditorState state, List<Node> nodes, {required bool outdent}) {
  if (!state.editable || !isLiveSiblingRange(state, nodes) ||
      nodes.any((node) => !canMoveBlock(node))) {
    return null;
  }
  final first = nodes.first;
  final parent = first.parent;
  if (parent == null) return null;
  if (outdent) {
    if (parent.path.isEmpty || !notionNestableBlockTypes.contains(parent.type) ||
        !canMoveBlock(parent)) {
      return null;
    }
    final destination = parent.path.next;
    return canMoveSiblingBlocks(state, nodes, destination) ? destination : null;
  }
  final index = first.path.last;
  if (index == 0) return null;
  final previous = parent.children[index - 1];
  if (!notionNestableBlockTypes.contains(previous.type) || !canMoveBlock(previous)) return null;
  final destination = previous.path.child(previous.children.length);
  return canMoveSiblingBlocks(state, nodes, destination) ? destination : null;
}
