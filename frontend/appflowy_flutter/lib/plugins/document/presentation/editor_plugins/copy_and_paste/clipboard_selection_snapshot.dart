import 'dart:convert';

import 'package:appflowy_editor/appflowy_editor.dart';

import '../actions/notion_block_range.dart';

/// Captures exactly the selection and content involved in an async clipboard
/// operation, so a delayed platform response cannot mutate a new selection.
class ClipboardSelectionSnapshot {
  ClipboardSelectionSnapshot._(this.selection, this.type, this.signature);

  final Selection selection;
  final SelectionType? type;
  final String signature;

  static List<Node> selectedNodes(EditorState state, Selection selection) {
    final anchor = state.getNodeAtPath(selection.normalized.start.path);
    if (anchor == null) return [];
    if (state.selectionType == SelectionType.block || selection.isCollapsed) {
      return selectedSiblingBlocks(state, anchor);
    }
    return state.getNodesInSelection(selection.normalized);
  }

  static ClipboardSelectionSnapshot? capture(EditorState state) {
    final selection = state.selection;
    if (state.isDisposed || selection == null) return null;
    final nodes = selectedNodes(state, selection);
    if (nodes.isEmpty) return null;
    return ClipboardSelectionSnapshot._(
      selection,
      state.selectionType,
      jsonEncode(nodes.map((node) => [node.id, node.toJson()]).toList()),
    );
  }

  bool isCurrent(EditorState state, {bool requireEditable = true}) {
    if (state.isDisposed || (requireEditable && !state.editable) ||
        state.selection != selection || state.selectionType != type) {
      return false;
    }
    return capture(state)?.signature == signature;
  }
}
