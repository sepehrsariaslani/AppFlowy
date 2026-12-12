import 'dart:convert';

import 'package:appflowy_editor/appflowy_editor.dart';

import '../actions/notion_block_range.dart';

/// Captures exactly the selection and content involved in an async clipboard
/// operation, so a delayed platform response cannot mutate a new selection.
class ClipboardSelectionSnapshot {
  ClipboardSelectionSnapshot._(this.selection, this.type, this.signature, this.document);

  final Document document;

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
      state.document,
    );
  }

  bool isCurrent(EditorState state, {bool requireEditable = true}) {
    if (state.isDisposed || !identical(state.document, document) ||
        (requireEditable && !state.editable) ||
        state.selection != selection || state.selectionType != type) {
      return false;
    }
    return capture(state)?.signature == signature;
  }
}


/// Text replacement may cross leaf siblings, but never flatten a parent and
/// its descendants. Whole-block cut has a separate subtree transaction.
bool canReplaceClipboardSelection(EditorState state) {
  final selection = state.selection?.normalized;
  if (state.isDisposed || !state.editable || selection == null) return false;
  final start = selection.start.path;
  final end = selection.end.path;
  if (selection.isCollapsed || start.equals(end)) return true;
  if (start.isEmpty || end.isEmpty || !start.parent.equals(end.parent)) {
    return false;
  }
  final parent = state.getNodeAtPath(start.parent);
  if (parent == null || start.last < 0 ||
      end.last < start.last || end.last >= parent.children.length) {
    return false;
  }
  return parent.children
      .sublist(start.last, end.last + 1)
      .every((node) => node.delta != null &&
          node.children.isEmpty && canMoveBlock(node),);
}
