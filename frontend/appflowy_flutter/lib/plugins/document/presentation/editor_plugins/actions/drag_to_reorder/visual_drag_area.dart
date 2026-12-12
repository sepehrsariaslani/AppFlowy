import 'dart:math';

import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter/material.dart';

import 'util.dart';
import '../notion_block_range.dart';
import 'column_drop_transaction.dart';

class VisualDragArea extends StatelessWidget {
  const VisualDragArea({
    super.key,
    required this.data,
    required this.dragNode,
    required this.editorState,
    this.draggedNodes,
  });

  final DragAreaBuilderData data;
  final Node dragNode;
  final EditorState editorState;
  final List<Node>? draggedNodes;

  @override
  Widget build(BuildContext context) {
    final targetNode = data.targetNode;

    final nodes = draggedNodes ?? selectedSiblingBlocks(editorState, dragNode);
    final ignore = !isLiveSiblingRange(editorState, nodes) ||
        nodes.any((node) => !canMoveBlock(node) || shouldIgnoreDragTarget(
          editorState: editorState,
          dragNode: node,
          targetPath: targetNode.path,
        ),);
    if (ignore) {
      return const SizedBox.shrink();
    }

    final selectable = targetNode.selectable;
    final renderBox = selectable?.context.findRenderObject() as RenderBox?;
    if (selectable == null || renderBox == null || !renderBox.attached || !renderBox.hasSize) {
      return const SizedBox.shrink();
    }

    final position = getDragAreaPosition(
      context,
      targetNode,
      data.dragOffset,
    );

    if (position == null) {
      return const SizedBox.shrink();
    }

    final (verticalPosition, horizontalPosition, globalBlockRect) = position;
    final sideDrop = horizontalPosition == HorizontalPosition.right ||
        (horizontalPosition == HorizontalPosition.left &&
            verticalPosition == VerticalPosition.middle);
    if (sideDrop && !canCreateColumnFromRange(editorState, nodes, targetNode)) {
      return const SizedBox.shrink();
    }
    if (!sideDrop) {
      final path = horizontalPosition == HorizontalPosition.center &&
              verticalPosition != VerticalPosition.top &&
              nodeTypesThatCanContainChildNode.contains(targetNode.type)
          ? targetNode.path.child(0)
          : verticalPosition == VerticalPosition.top
              ? targetNode.path
              : targetNode.path.next;
      if (!canMoveSiblingBlocks(editorState, nodes, path)) {
        return const SizedBox.shrink();
      }
    }

    // 44 is the width of the drag indicator
    final indicatorWidth = min(44.0, globalBlockRect.width / 4);
    final width = max(0.0, globalBlockRect.width - indicatorWidth);
    final rtl = Directionality.of(context) == TextDirection.rtl;
    final contentLeft = globalBlockRect.left + (rtl ? 0 : indicatorWidth);
    final contentRight = globalBlockRect.right - (rtl ? indicatorWidth : 0);

    Widget child = Container(
      height: 2,
      width: max(width, 0.0),
      color: Theme.of(context).colorScheme.primary,
    );

    // if the horizontal position is right, we need to show the indicator on the right side of the target node
    //  which represent moving the target node and drag node inside the column block.
    if (horizontalPosition == HorizontalPosition.left &&
        verticalPosition == VerticalPosition.middle) {
      return Positioned(
        top: globalBlockRect.top,
        height: globalBlockRect.height,
        left: contentLeft,
        child: Container(
          width: 2,
          color: Theme.of(context).colorScheme.primary,
        ),
      );
    }

    if (horizontalPosition == HorizontalPosition.right) {
      return Positioned(
        top: globalBlockRect.top,
        height: globalBlockRect.height,
        left: contentRight - 2,
        child: Container(
          width: 2,
          color: Theme.of(context).colorScheme.primary,
        ),
      );
    }

    // If the horizontal position is center, we need to show two indicators
    //which represent moving the block as the child of the target node.
    if (horizontalPosition == HorizontalPosition.center) {
      final breakWidth = min(22.0, width / 4);
      final padding = min(8.0, width / 4);
      child = Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            height: 2,
            width: breakWidth,
            color: Theme.of(context).colorScheme.primary,
          ),
          SizedBox(width: padding),
          Container(
            height: 2,
            width: max(0.0, width - breakWidth - padding),
            color: Theme.of(context).colorScheme.primary,
          ),
        ],
      );
    }

    return Positioned(
      top: verticalPosition == VerticalPosition.top
          ? globalBlockRect.top
          : globalBlockRect.bottom,
      // 44 is the width of the drag indicator
      left: contentLeft,
      child: child,
    );
  }
}
