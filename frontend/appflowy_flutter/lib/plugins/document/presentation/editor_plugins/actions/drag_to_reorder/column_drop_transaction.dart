import 'package:appflowy/plugins/document/presentation/editor_plugins/columns/column_resize_logic.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy_editor/appflowy_editor.dart';

import '../notion_block_range.dart';

/// Side drops create or extend the column layout, never insert a paragraph
/// directly into a structural columns wrapper.
bool canCreateColumnFromRange(
  EditorState state, List<Node> nodes, Node target,
) {
  if (!state.editable || !isLiveSiblingRange(state, nodes) ||
      target.path.isEmpty ||
      state.getNodeAtPath(target.path)?.id != target.id ||
      nodes.any((node) => !canMoveBlock(node) ||
          node.path.equals(target.path) ||
          node.path.isAncestorOf(target.path),)) {
    return false;
  }
  final parent = target.parent;
  if (parent == null || target.isInTable ||
      target.type == SimpleTableBlockKeys.type ||
      target.type == TableBlockKeys.type ||
      target.type == SimpleColumnsBlockKeys.type) {
    return false;
  }
  if (target.type == SimpleColumnBlockKeys.type) {
    return parent.type == SimpleColumnsBlockKeys.type &&
        parent.children.every((node) => node.type == SimpleColumnBlockKeys.type);
  }
  return !nodes.any((node) => target.path.isAncestorOf(node.path)) &&
      parent.type != SimpleColumnsBlockKeys.type &&
      parent.type != SimpleColumnBlockKeys.type &&
      canMoveBlock(target);
}

/// Apply the same physical edge in both writing directions.
bool insertColumnBefore({required bool physicalLeft, required bool rtl}) =>
    physicalLeft != rtl;

Path _pathAfterDelete(Path path, DeleteOperation operation) {
  final deleted = operation.path;
  if (path.length < deleted.length ||
      !path.sublist(0, deleted.length - 1).equals(deleted.parent)) {
    return path;
  }
  final index = deleted.length - 1;
  if (path[index] <= deleted.last) return path;
  return [...path.sublist(0, index),
    path[index] - operation.nodes.length, ...path.sublist(index + 1),];
}

/// Uses the existing application insert/delete persistence protocol. New
/// layout and copied content have new IDs; the original subtrees are removed
/// in the same transaction. Do not attach live linked-list nodes to wrappers
/// before the transaction is applied.
Transaction? buildColumnFromRange(
  EditorState state, List<Node> nodes, Node target, {
  required bool before,
}) {
  if (!canCreateColumnFromRange(state, nodes, target)) return null;
  final transaction = state.transaction;
  final copies = nodes.map((node) => node.deepCopy()).toList();
  final sourcePath = nodes.first.path;
  final sourceParent = nodes.first.parent!;
  final existingColumn = target.type == SimpleColumnBlockKeys.type;
  Path insertedColumnPath;
  if (existingColumn) {
    final parent = target.parent!;
    final count = parent.children.length;
    final ratios = normalizedColumnRatios(parent.children.map(
      (column) => column.attributes[SimpleColumnBlockKeys.ratio],
    ),);
    for (var index = 0; index < count; index++) {
      transaction.updateNode(parent.children[index], {
        SimpleColumnBlockKeys.ratio: ratios[index] * count / (count + 1),
      });
    }
    final slot = before ? target.path : target.path.next;
    transaction.insertNode(slot, simpleColumnNode(
      children: copies, ratio: 1.0 / (count + 1),
    ), deepCopy: false,);
    insertedColumnPath = slot;
  } else {
    final targetColumn = simpleColumnNode(
      children: [target.deepCopy()], ratio: .5,
    );
    final movedColumn = simpleColumnNode(children: copies, ratio: .5);
    transaction.insertNode(target.path, simpleColumnsNode(children: before
        ? [movedColumn, targetColumn] : [targetColumn, movedColumn],),
        deepCopy: false,);
    insertedColumnPath = target.path.child(before ? 0 : 1);
    transaction.deleteNode(target);
  }

  // Keep a column which loses its last content block editable. Insert before
  // deleting the original range so the engine transforms both original paths.
  if (sourceParent.type == SimpleColumnBlockKeys.type &&
      sourceParent.children.length == nodes.length) {
    transaction.insertNode(sourcePath, paragraphNode());
  }
  // Selection follows the new wrapper, not the old selection paths.
  // Its insertion precedes any subsequent insert/delete operations.
  final operations = transaction.operations;
  final wrapperIndex = operations.indexWhere((op) => op is InsertOperation);
  for (final op in operations.skip(wrapperIndex + 1)) {
    if (op is DeleteOperation) {
      insertedColumnPath = _pathAfterDelete(insertedColumnPath, op);
    } else if (op is InsertOperation &&
        insertedColumnPath.length >= op.path.length &&
        insertedColumnPath.sublist(0, op.path.length - 1).equals(op.path.parent) &&
        insertedColumnPath[op.path.length - 1] >= op.path.last) {
      final index = op.path.length - 1;
      insertedColumnPath = [...insertedColumnPath.sublist(0, index),
        insertedColumnPath[index] + op.nodes.length,
        ...insertedColumnPath.sublist(index + 1),];
    }
  }
  transaction.deleteNodesAtPath(sourcePath, nodes.length);
  final deletion = transaction.operations.last;
  if (deletion is DeleteOperation) {
    insertedColumnPath = _pathAfterDelete(insertedColumnPath, deletion);
  }
  transaction
    ..customSelectionType = SelectionType.block
    ..afterSelection = Selection(
      start: Position(path: insertedColumnPath.child(0)),
      end: Position(path: insertedColumnPath.child(copies.length - 1),
          offset: copies.last.delta?.length ?? 1,),
    );
  return transaction;
}
