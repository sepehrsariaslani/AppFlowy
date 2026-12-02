import 'package:appflowy/plugins/document/presentation/editor_plugins/callout/callout_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/columns/simple_column_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/columns/simple_columns_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/quote/quote_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/simple_table/simple_table_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/simple_table/simple_table_cell_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/simple_table/simple_table_row_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/toggle/toggle_block_component.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_editor_plugins/appflowy_editor_plugins.dart' show CodeBlockKeys;

const int syncedBlockSnapshotMaxNodes = 500;
const int syncedBlockSnapshotMaxDepth = 24;

/// A root block that can be referenced as one local synced-block source.
/// Structural table parts are only accepted below their owning table node.
bool canMirrorSyncedBlockRootType(String type) => {
      ParagraphBlockKeys.type,
      HeadingBlockKeys.type,
      BulletedListBlockKeys.type,
      NumberedListBlockKeys.type,
      TodoListBlockKeys.type,
      QuoteBlockKeys.type,
      CalloutBlockKeys.type,
      ToggleListBlockKeys.type,
      SimpleTableBlockKeys.type,
      SimpleColumnsBlockKeys.type,
      CodeBlockKeys.type,
      DividerBlockKeys.type,
    }.contains(type);

/// Validate the complete source subtree before rendering or detaching it.
/// Unknown blocks, active references and external content are rejected instead
/// of being represented by a text or URL fallback.
bool isSupportedSyncedBlockSnapshot(Node root) {
  if (!canMirrorSyncedBlockRootType(root.type)) return false;

  final pending = <(Node, int)>[(root, 0)];
  var visited = 0;
  while (pending.isNotEmpty) {
    final (node, depth) = pending.removeLast();
    visited++;
    if (visited > syncedBlockSnapshotMaxNodes ||
        depth > syncedBlockSnapshotMaxDepth ||
        !_supportedTreeType(node.type)) {
      return false;
    }
    if (node.delta != null && !_hasSafeInlineDelta(node.delta!)) return false;
    if ({
      ParagraphBlockKeys.type,
      HeadingBlockKeys.type,
      BulletedListBlockKeys.type,
      NumberedListBlockKeys.type,
      TodoListBlockKeys.type,
      CalloutBlockKeys.type,
      CodeBlockKeys.type,
    }.contains(node.type) &&
        node.delta == null) {
      return false;
    }

    if (node.type == ParagraphBlockKeys.type ||
        node.type == HeadingBlockKeys.type ||
        node.type == CodeBlockKeys.type ||
        node.type == DividerBlockKeys.type) {
      if (node.children.isNotEmpty) return false;
    } else if (node.type == SimpleTableBlockKeys.type) {
      if (node.children.isEmpty ||
          node.children.any((child) => child.type != SimpleTableRowBlockKeys.type)) {
        return false;
      }
    } else if (node.type == SimpleTableRowBlockKeys.type) {
      if (node.children.isEmpty ||
          node.children.any((child) => child.type != SimpleTableCellBlockKeys.type)) {
        return false;
      }
    } else if (node.type == SimpleTableCellBlockKeys.type) {
      if (node.children.isEmpty ||
          node.children.any((child) =>
              child.type != ParagraphBlockKeys.type || child.children.isNotEmpty)) {
        return false;
      }
    } else if (node.type == SimpleColumnsBlockKeys.type) {
      if (node.children.length < 2 ||
          node.children.any((child) => child.type != SimpleColumnBlockKeys.type)) {
        return false;
      }
    } else if (node.type == SimpleColumnBlockKeys.type) {
      if (node.children.isEmpty ||
          node.children.any((child) =>
              child.type == SimpleColumnBlockKeys.type ||
              child.type == SimpleTableRowBlockKeys.type ||
              child.type == SimpleTableCellBlockKeys.type)) {
        return false;
      }
    }

    for (final child in node.children) {
      pending.add((child, depth + 1));
    }
  }

  return true;
}

bool _supportedTreeType(String type) =>
    canMirrorSyncedBlockRootType(type) ||
    type == SimpleTableRowBlockKeys.type ||
    type == SimpleTableCellBlockKeys.type ||
    type == SimpleColumnBlockKeys.type;

bool _hasSafeInlineDelta(Delta delta) {
  for (final operation in delta) {
    if (operation is! TextInsert) return false;
    final attributes = operation.attributes;
    if (attributes == null) continue;
    for (final entry in attributes.entries) {
      final key = entry.key.toLowerCase();
      if (key.contains('mention') ||
          key.contains('embed') ||
          key.contains('image') ||
          key.contains('attachment') ||
          key.contains('page_id') ||
          key.contains('block_id') ||
          entry.value is Map ||
          entry.value is List) {
        return false;
      }
    }
  }
  return true;
}
