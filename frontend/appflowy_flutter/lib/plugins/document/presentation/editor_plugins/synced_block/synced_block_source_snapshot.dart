import 'dart:convert';

import 'package:appflowy/plugins/document/application/document_data_pb_extension.dart';
import 'package:appflowy_backend/protobuf/flowy-document/protobuf.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/callout/callout_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/columns/simple_column_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/columns/simple_columns_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/quote/quote_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/simple_table/simple_table_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/simple_table/simple_table_cell_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/simple_table/simple_table_row_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/toggle/toggle_block_component.dart';
import 'package:appflowy_editor/appflowy_editor.dart' hide QuoteBlockKeys;
import 'package:appflowy_editor_plugins/appflowy_editor_plugins.dart' show CodeBlockKeys;

const int syncedBlockSnapshotMaxNodes = 500;
const int syncedBlockSnapshotMaxDepth = 24;
const int syncedBlockSnapshotMaxBytes = 512 * 1024;

/// Read a connected, complete subtree without recursively following corrupt,
/// cyclic or missing child references in the generic document decoder.
Node? buildSyncedSourceSnapshot(DocumentDataPB document, String sourceId) {
  try {
    final source = document.blocks[sourceId];
    if (source == null || source.id != sourceId ||
        sourceId == document.pageId) {
      return null;
    }
    final ancestors = <String>{sourceId};
    BlockPB child = source;
    while (child.id != document.pageId) {
      final parent = document.blocks[child.parentId];
      if (parent == null || parent.id != child.parentId ||
          !ancestors.add(parent.id) || ancestors.length > 128 ||
          (document.meta.childrenMap[parent.childrenId]?.children
                  .where((id) => id == child.id).length ?? 0) != 1) {
        return null;
      }
      child = parent;
    }

    final visited = <String>{};
    Node read(String id, int depth, String? parentId) {
      final block = document.blocks[id];
      if (block == null || block.id != id ||
          (parentId != null && block.parentId != parentId) ||
          depth > syncedBlockSnapshotMaxDepth ||
          !visited.add(id) || visited.length > syncedBlockSnapshotMaxNodes ||
          !_supportedTreeType(block.ty)) {
        throw const FormatException('Invalid synced source tree');
      }
      if (block.externalType.isNotEmpty &&
          (block.externalType != 'text' || block.externalId.isEmpty ||
              !document.meta.textMap.containsKey(block.externalId))) {
        throw const FormatException('Missing or unsupported external block data');
      }
      final children = document.meta.childrenMap[block.childrenId]?.children;
      final nodes = <Node>[];
      if (children != null) {
        for (final childId in children) {
          nodes.add(read(childId, depth + 1, id));
        }
      }
      return block.toNode(children: nodes, meta: document.meta);
    }

    final root = read(sourceId, 0, null);
    return isSupportedSyncedBlockSnapshot(root) ? root : null;
  } catch (_) {
    return null;
  }
}

/// Serialize only document data, never runtime state or source text IDs.
String? encodeSyncedSnapshot(Node node) {
  try {
    if (!isSupportedSyncedBlockSnapshot(node)) return null;
    final encoded = jsonEncode(node.toJson());
    return utf8.encode(encoded).length <= syncedBlockSnapshotMaxBytes
        ? encoded : null;
  } catch (_) {
    return null;
  }
}

/// The result owns a fresh node tree and fresh block IDs. It never inherits
/// source ExternalValues, widget state, or nested mutable attribute maps.
Node? decodeSyncedSnapshot(String encoded) {
  try {
    if (encoded.length > syncedBlockSnapshotMaxBytes ||
        utf8.encode(encoded).length > syncedBlockSnapshotMaxBytes) {
      return null;
    }
    var count = 0;
    Node read(dynamic value, int depth) {
      if (value is! Map || value['type'] is! String ||
          depth > syncedBlockSnapshotMaxDepth ||
          ++count > syncedBlockSnapshotMaxNodes) {
        throw const FormatException('Invalid synced snapshot');
      }
      final attributes = value['data'] ?? <String, dynamic>{};
      final children = value['children'] ?? <dynamic>[];
      if (attributes is! Map || children is! List) {
        throw const FormatException('Invalid synced snapshot fields');
      }
      return Node(
        type: value['type'] as String,
        attributes: Map<String, dynamic>.from(attributes),
        children: children.map((item) => read(item, depth + 1)).toList(),
      );
    }
    final node = read(jsonDecode(encoded), 0);
    return isSupportedSyncedBlockSnapshot(node) ? node : null;
  } catch (_) {
    return null;
  }
}

Node? independentSyncedSnapshot(Node source) {
  final encoded = encodeSyncedSnapshot(source);
  return encoded == null ? null : decodeSyncedSnapshot(encoded);
}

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
    if (node != root) {
      final parentType = node.parent?.type;
      if ((node.type == SimpleTableRowBlockKeys.type &&
              parentType != SimpleTableBlockKeys.type) ||
          (node.type == SimpleTableCellBlockKeys.type &&
              parentType != SimpleTableRowBlockKeys.type) ||
          (node.type == SimpleColumnBlockKeys.type &&
              parentType != SimpleColumnsBlockKeys.type)) {
        return false;
      }
    }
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
          node.children.any(
            (child) =>
                child.type != ParagraphBlockKeys.type || child.children.isNotEmpty,
          )) {
        return false;
      }
    } else if (node.type == SimpleColumnsBlockKeys.type) {
      if (node.children.length < 2 ||
          node.children.any((child) => child.type != SimpleColumnBlockKeys.type)) {
        return false;
      }
    } else if (node.type == SimpleColumnBlockKeys.type) {
      if (node.children.isEmpty ||
          node.children.any(
            (child) =>
                child.type == SimpleColumnBlockKeys.type ||
                child.type == SimpleTableRowBlockKeys.type ||
                child.type == SimpleTableCellBlockKeys.type,
          )) {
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
