import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_editor/appflowy_editor.dart'
    hide QuoteBlockKeys, quoteNode;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../notion_block_range.dart';
import '../../undo_redo/notion_history.dart';
import 'column_drop_transaction.dart';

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
  if (editorState.isDisposed || !editorState.editable ||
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
  if (sideDrop) {
    final transaction = buildColumnFromRange(
      editorState, nodes, targetNode,
      before: insertColumnBefore(
        physicalLeft: horizontalPosition == HorizontalPosition.left,
        rtl: Directionality.of(context) == TextDirection.rtl,
      ),
    );
    if (transaction != null) {
      sealEditorHistory(editorState);
      await editorState.apply(transaction, skipHistoryDebounce: true);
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
  sealEditorHistory(editorState);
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
