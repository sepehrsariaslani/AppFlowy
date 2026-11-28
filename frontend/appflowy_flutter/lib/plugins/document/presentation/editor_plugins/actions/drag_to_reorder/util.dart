import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_editor/appflowy_editor.dart'
    hide QuoteBlockKeys, quoteNode;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../notion_block_range.dart';

enum HorizontalPosition { left, center, right }

enum VerticalPosition { top, middle, bottom }

List<String> nodeTypesThatCanContainChildNode = [
  ParagraphBlockKeys.type,
  BulletedListBlockKeys.type,
  NumberedListBlockKeys.type,
  QuoteBlockKeys.type,
  TodoListBlockKeys.type,
  ToggleListBlockKeys.type,
];

Future<void> dragToMoveNode(
  BuildContext context, {
  required Node node,
  required Offset dragOffset,
  Path? acceptedPath,
  List<Node>? draggedNodes,
}) async {
  if (acceptedPath == null) {
    Log.info('acceptedPath is null');
    return;
  }

  final editorState = context.read<EditorState>();
  if (!editorState.editable ||
      editorState.getNodeAtPath(node.path)?.id != node.id) return;
  final nodes = draggedNodes ?? selectedSiblingBlocks(editorState, node);
  if (!isLiveSiblingRange(editorState, nodes) ||
      nodes.any((node) => !canMoveBlock(node))) return;
  final targetNode = editorState.getNodeAtPath(acceptedPath);
  if (targetNode == null) {
    Log.info('targetNode is null');
    return;
  }

  if (nodes.any((dragged) => shouldIgnoreDragTarget(
    editorState: editorState,
    dragNode: dragged,
    targetPath: acceptedPath,
  ))) {
    Log.info('Drop ignored: node($node, ${node.path}), path($acceptedPath)');
    return;
  }

  final position = getDragAreaPosition(context, targetNode, dragOffset);
  if (position == null) {
    Log.info('position is null');
    return;
  }

  final (verticalPosition, horizontalPosition, _) = position;
  Path newPath = targetNode.path;
  final sideDrop = horizontalPosition == HorizontalPosition.right ||
      (horizontalPosition == HorizontalPosition.left &&
          verticalPosition == VerticalPosition.middle);
  // Side-by-side placement for a range is handled separately from a
  // normal sibling move; do not silently move only its first block.
  if (sideDrop && nodes.length != 1) return;

  // if the horizontal position is right, creating a column block to contain the target node and the drag node
  if (horizontalPosition == HorizontalPosition.right) {
    // 1. if the targetNode is a column block, it means we should create a column block to contain the node and insert the column node to the target node's parent
    // 2. if the targetNode is not a column block, it means we should create a columns block to contain the target node and the drag node
    final transaction = editorState.transaction;
    final targetNodeParent = targetNode.columnsParent;

    if (targetNodeParent != null) {
      final length = targetNodeParent.children.length;
      final ratios = targetNodeParent.children
          .map(
            (e) =>
                e.attributes[SimpleColumnBlockKeys.ratio]?.toDouble() ??
                1.0 / length,
          )
          .map((e) => e * length / (length + 1))
          .toList();

      final columnNode = simpleColumnNode(
        children: [node.deepCopy()],
        ratio: 1.0 / (length + 1),
      );
      for (final (index, column) in targetNodeParent.children.indexed) {
        transaction.updateNode(column, {
          ...column.attributes,
          SimpleColumnBlockKeys.ratio: ratios[index],
        });
      }

      transaction.insertNode(targetNode.path.next, columnNode);
      transaction.deleteNode(node);
    } else {
      final columnsNode = simpleColumnsNode(
        children: [
          simpleColumnNode(children: [targetNode.deepCopy()], ratio: 0.5),
          simpleColumnNode(children: [node.deepCopy()], ratio: 0.5),
        ],
      );

      transaction.insertNode(newPath, columnsNode);
      transaction.deleteNode(targetNode);
      transaction.deleteNode(node);
    }

    if (transaction.operations.isNotEmpty) {
      await editorState.apply(transaction);
    }
    return;
  } else if (horizontalPosition == HorizontalPosition.left &&
      verticalPosition == VerticalPosition.middle) {
    // 1. if the target node is a column block, we should create a column block to contain the node and insert the column node to the target node's parent
    // 2. if the target node is not a column block, we should create a columns block to contain the target node and the drag node
    final transaction = editorState.transaction;
    final targetNodeParent = targetNode.columnsParent;
    if (targetNodeParent != null) {
      // find the previous sibling node of the target node
      final length = targetNodeParent.children.length;
      final ratios = targetNodeParent.children
          .map(
            (e) =>
                e.attributes[SimpleColumnBlockKeys.ratio]?.toDouble() ??
                1.0 / length,
          )
          .map((e) => e * length / (length + 1))
          .toList();
      final columnNode = simpleColumnNode(
        children: [node.deepCopy()],
        ratio: 1.0 / (length + 1),
      );

      for (final (index, column) in targetNodeParent.children.indexed) {
        transaction.updateNode(column, {
          ...column.attributes,
          SimpleColumnBlockKeys.ratio: ratios[index],
        });
      }

      transaction.insertNode(targetNode.path, columnNode);
      transaction.deleteNode(node);
    } else {
      final columnsNode = simpleColumnsNode(
        children: [
          simpleColumnNode(children: [node.deepCopy()], ratio: 0.5),
          simpleColumnNode(children: [targetNode.deepCopy()], ratio: 0.5),
        ],
      );

      transaction.insertNode(newPath, columnsNode);
      transaction.deleteNode(targetNode);
      transaction.deleteNode(node);
    }

    if (transaction.operations.isNotEmpty) {
      await editorState.apply(transaction);
    }
    return;
  }
  // Determine the new path based on drop position
  // For VerticalPosition.top, we keep the target node's path
  if (horizontalPosition == HorizontalPosition.center &&
      verticalPosition != VerticalPosition.top &&
      nodeTypesThatCanContainChildNode.contains(targetNode.type)) {
    newPath = newPath.child(0);
  } else if (verticalPosition != VerticalPosition.top) {
    newPath = newPath.next;
  }

  final transaction = buildSiblingMove(editorState, nodes, newPath);
  if (transaction == null) return;
  await editorState.apply(transaction, skipHistoryDebounce: true);
}

(VerticalPosition, HorizontalPosition, Rect)? getDragAreaPosition(
  BuildContext context,
  Node dragTargetNode,
  Offset dragOffset,
) {
  final selectable = dragTargetNode.selectable;
  final renderBox = selectable?.context.findRenderObject() as RenderBox?;
  if (selectable == null || renderBox == null || !renderBox.attached || !renderBox.hasSize) {
    return null;
  }

  // disable the table cell block
  if (dragTargetNode.parent?.type == TableCellBlockKeys.type) {
    return null;
  }

  final globalBlockOffset = renderBox.localToGlobal(Offset.zero);
  final globalBlockRect = globalBlockOffset & renderBox.size;

  // Check if the dragOffset is within the globalBlockRect
  final isInside = globalBlockRect.contains(dragOffset);

  if (!isInside) {
    Log.info(
      'the drag offset is not inside the block, dragOffset($dragOffset), globalBlockRect($globalBlockRect)',
    );
    return null;
  }

  final zone = classifyBlockDrop(globalBlockRect, dragOffset,
    canNest: nodeTypesThatCanContainChildNode.contains(dragTargetNode.type));
  if (zone == null) return null;
  return (zone.$1, zone.$2, globalBlockRect);
}

/// Physical column edges are kept left/right to match the existing column
/// transaction model. Compute from local coordinates, not screen origin.
/// Top/bottom edges move siblings; the middle supports columns or nesting.
(VerticalPosition, HorizontalPosition)? classifyBlockDrop(
  Rect rect, Offset pointer, {required bool canNest}
) {
  if (rect.width <= 0 || rect.height <= 0 || !rect.contains(pointer)) return null;
  final x = pointer.dx - rect.left;
  final y = (pointer.dy - rect.top) / rect.height;
  final edge = (rect.width * .15).clamp(16.0, 64.0).toDouble();
  final startEdge = rect.width >= 160 && x < edge;
  final endEdge = rect.width >= 160 && x >= rect.width - edge;
  if (y < 1 / 3) return (VerticalPosition.top, HorizontalPosition.left);
  if (y >= 2 / 3) return (VerticalPosition.bottom, HorizontalPosition.left);
  if (endEdge) return (VerticalPosition.middle, HorizontalPosition.right);
  if (startEdge) return (VerticalPosition.middle, HorizontalPosition.left);
  if (canNest && rect.width >= 120) {
    return (VerticalPosition.middle, HorizontalPosition.center);
  }
  return (VerticalPosition.bottom, HorizontalPosition.left);
}

bool shouldIgnoreDragTarget({
  required EditorState editorState,
  required Node dragNode,
  required Path? targetPath,
}) {
  if (targetPath == null) {
    return true;
  }

  if (dragNode.path.equals(targetPath)) {
    return true;
  }

  if (dragNode.path.isAncestorOf(targetPath)) {
    return true;
  }

  final targetNode = editorState.getNodeAtPath(targetPath);
  if (targetNode != null &&
      targetNode.isInTable &&
      targetNode.type != SimpleTableBlockKeys.type) {
    return true;
  }

  return false;
}
