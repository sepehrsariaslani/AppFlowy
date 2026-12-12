import 'package:appflowy/plugins/document/presentation/editor_notification.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/actions/drag_to_reorder/util.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/actions/drag_to_reorder/visual_drag_area.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_popover/appflowy_popover.dart';
import 'package:flutter/material.dart';

import 'draggable_option_button_feedback.dart';
import 'option_button.dart';
import '../notion_block_range.dart';

// this flag is used to disable the tooltip of the block when it is dragged
ValueNotifier<bool> isDraggingAppFlowyEditorBlock = ValueNotifier(false);

class DraggableOptionButton extends StatefulWidget {
  const DraggableOptionButton({
    super.key,
    required this.controller,
    required this.editorState,
    required this.blockComponentContext,
    required this.blockComponentBuilder,
  });

  final PopoverController controller;
  final EditorState editorState;
  final BlockComponentContext blockComponentContext;
  final Map<String, BlockComponentBuilder> blockComponentBuilder;

  @override
  State<DraggableOptionButton> createState() => _DraggableOptionButtonState();
}

class _DraggableOptionButtonState extends State<DraggableOptionButton> {
  late Node node;
  late BlockComponentContext blockComponentContext;

  Offset? globalPosition;
  List<Node> _draggedNodes = const [];
  bool _active = false;

  @override
  void initState() {
    super.initState();

    // copy the node to avoid the node in document being updated
    node = widget.blockComponentContext.node.deepCopy();
  }

  @override
  void dispose() {
    if (_active) {
      _finishDrag();
    }
    node.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Draggable<Node>(
      maxSimultaneousDrags: widget.editorState.editable ? 1 : 0,
      data: node,
      onDragStarted: _onDragStart,
      onDragUpdate: _onDragUpdate,
      onDragEnd: _onDragEnd,
      feedback: DraggleOptionButtonFeedback(
        controller: widget.controller,
        editorState: widget.editorState,
        blockComponentContext: widget.blockComponentContext,
        blockComponentBuilder: widget.blockComponentBuilder,
      ),
      child: OptionButton(
        isDragging: isDraggingAppFlowyEditorBlock,
        controller: widget.controller,
        editorState: widget.editorState,
        blockComponentContext: widget.blockComponentContext,
      ),
    );
  }

  void _onDragStart() {
    globalPosition = null;
    _draggedNodes = selectedSiblingBlocks(
      widget.editorState, widget.blockComponentContext.node,
    );
    _active = true;
    EditorNotification.dragStart().post(editorState: widget.editorState);
    isDraggingAppFlowyEditorBlock.value = true;
    widget.editorState.selectionService.removeDropTarget();
  }

  void _onDragUpdate(DragUpdateDetails details) {
    if (!mounted || !widget.editorState.editable ||
        !isLiveSiblingRange(widget.editorState, _draggedNodes)) {
      return;
    }
    isDraggingAppFlowyEditorBlock.value = true;

    final offset = details.globalPosition;

    widget.editorState.selectionService.renderDropTargetForOffset(
      offset,
      interceptor: (context, targetNode) {
        // if the cursor node is in a columns block or a column block,
        //  we will return the node's parent instead to support dragging a node to the inside of a columns block or a column block.
        final parentColumnNode = targetNode.columnParent;
        if (parentColumnNode != null) {
          final position = getDragAreaPosition(
            context,
            targetNode,
            offset,
          );

          if (position != null && position.$2 == HorizontalPosition.right) {
            return parentColumnNode;
          }

          if (position != null &&
              position.$2 == HorizontalPosition.left &&
              position.$1 == VerticalPosition.middle) {
            return parentColumnNode;
          }
        }

        // return simple table block if the target node is in a simple table block
        final parentSimpleTableNode = targetNode.parentTableNode;
        if (parentSimpleTableNode != null) {
          return parentSimpleTableNode;
        }

        return targetNode;
      },
      builder: (context, data) {
        return VisualDragArea(
          editorState: widget.editorState,
          data: data,
          dragNode: widget.blockComponentContext.node,
          draggedNodes: _draggedNodes,
        );
      },
    );

    globalPosition = details.globalPosition;

    // auto scroll the page when the drag position is at the edge of the screen
    widget.editorState.scrollService?.startAutoScroll(
      details.globalPosition,
    );
  }

  void _onDragEnd(DraggableDetails details) {
    if (!_active) return;
    isDraggingAppFlowyEditorBlock.value = false;
    if (!widget.editorState.isDisposed) {
      widget.editorState.scrollService?.stopAutoScroll();
      widget.editorState.selectionService.removeDropTarget();
    }
    final offset = globalPosition;
    globalPosition = null;
    if (offset == null || !mounted || widget.editorState.isDisposed ||
        !widget.editorState.editable ||
        !isLiveSiblingRange(widget.editorState, _draggedNodes)) {
      _finishDrag();
      return;
    }

    final data = widget.editorState.selectionService.getDropTargetRenderData(
      offset,
      interceptor: (context, targetNode) {
        // if the cursor node is in a columns block or a column block,
        //  we will return the node's parent instead to support dragging a node to the inside of a columns block or a column block.
        final parentColumnNode = targetNode.columnParent;
        if (parentColumnNode != null) {
          final position = getDragAreaPosition(
            context,
            targetNode,
            offset,
          );

          if (position != null && position.$2 == HorizontalPosition.right) {
            return parentColumnNode;
          }

          if (position != null &&
              position.$2 == HorizontalPosition.left &&
              position.$1 == VerticalPosition.middle) {
            return parentColumnNode;
          }
        }

        // return simple table block if the target node is in a simple table block
        final parentSimpleTableNode = targetNode.parentTableNode;
        if (parentSimpleTableNode != null) {
          return parentSimpleTableNode;
        }

        return targetNode;
      },
    );

    dragToMoveNode(
      context,
      node: widget.blockComponentContext.node,
      acceptedPath: data?.cursorNode?.path,
      dragOffset: offset,
      draggedNodes: _draggedNodes,
    ).catchError((Object error, StackTrace stackTrace) {
      Log.error(error);
    }).whenComplete(_finishDrag);
  }

  void _finishDrag() {
    if (!_active) return;
    _active = false;
    _draggedNodes = const [];
    globalPosition = null;
    isDraggingAppFlowyEditorBlock.value = false;
    if (!widget.editorState.isDisposed) {
      widget.editorState.scrollService?.stopAutoScroll();
      widget.editorState.selectionService.removeDropTarget();
    }
    EditorNotification.dragEnd().post(editorState: widget.editorState);
  }
}
