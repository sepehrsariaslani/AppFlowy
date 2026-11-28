import 'dart:async';
import 'dart:convert';

import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/clipboard_service.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/shared/clipboard_state.dart';
import 'package:appflowy_backend/log.dart';
import 'package:provider/provider.dart';

import 'clipboard_selection_snapshot.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter/material.dart';

/// Copy.
///
/// - support
///   - desktop
///   - web
///   - mobile
///
final CommandShortcutEvent customCopyCommand = CommandShortcutEvent(
  key: 'copy the selected content',
  getDescription: () => AppFlowyEditorL10n.current.cmdCopySelection,
  command: 'ctrl+c',
  macOSCommand: 'cmd+c',
  handler: _copyCommandHandler,
);

CommandShortcutEventHandler _copyCommandHandler =
    (editorState) => handleCopyCommand(editorState);

KeyEventResult handleCopyCommand(
  EditorState editorState, {
  bool isCut = false,
}) {
  final data = buildNotionClipboardData(editorState, isCut: isCut);
  if (data == null) return KeyEventResult.ignored;
  unawaited(() async {
    try {
      final written = await getIt<ClipboardService>().trySetData(data);
      final context = editorState.document.root.context;
      if (written && !isCut && !editorState.isDisposed &&
          context != null && context.mounted) {
        context.read<ClipboardState?>()?.didPaste();
      }
    } catch (error) {
      Log.error('Unable to write editor clipboard');
    }
  }());
  return KeyEventResult.handled;
}

ClipboardServiceData? buildNotionClipboardData(
  EditorState editorState, {
  bool isCut = false,
}) {
  final selection = editorState.selection?.normalized;
  if (editorState.isDisposed || selection == null) return null;

  String? text;
  Document document;
  if (editorState.selectionType == SelectionType.block ||
      selection.isCollapsed) {
    final nodes = ClipboardSelectionSnapshot.selectedNodes(editorState, selection);
    if (nodes.isEmpty) return null;
    final lines = <String>[];
    void collect(Node node) {
      final delta = node.delta;
      if (delta != null) lines.add(delta.toPlainText());
      for (final child in node.children) {
        collect(child);
      }
    }
    for (final node in nodes) {
      collect(node);
    }
    text = lines.join('\n');
    document = Document.blank()
      ..insert([0], nodes.map((node) => _handleNode(node, isCut)));
  } else {
    text = editorState.getTextInSelection(selection).join('\n');
    document = _buildCopiedDocument(
      editorState,
      selection,
      isCut: isCut,
    );
  }

  String? html;
  try {
    html = documentToHTML(document);
  } catch (_) {
    // Preserve native and plain formats even for a block HTML cannot encode.
    Log.info('Editor clipboard HTML export unavailable');
  }
  return ClipboardServiceData(
    plainText: text,
    html: html,
    inAppJson: jsonEncode(document.toJson()),
  );
}

Document _buildCopiedDocument(
  EditorState editorState,
  Selection selection, {
  bool isCut = false,
}) {
  // filter the table nodes
  final filteredNodes = <Node>[];
  final selectedNodes = editorState.getSelectedNodes(selection: selection);
  final nodes = _handleSubPageNodes(selectedNodes, isCut);
  for (final node in nodes) {
    if (node.type == SimpleTableCellBlockKeys.type) {
      // if the node is a table cell, we will fetch its children instead.
      filteredNodes.addAll(node.children);
    } else if (node.type == SimpleTableRowBlockKeys.type) {
      // if the node is a table row, we will fetch its children's children instead.
      filteredNodes.addAll(node.children.expand((e) => e.children));
    } else if (node.type == SimpleColumnBlockKeys.type) {
      // if the node is a column block, we will fetch its children instead.
      filteredNodes.addAll(node.children);
    } else if (node.type == SimpleColumnsBlockKeys.type) {
      // if the node is a columns block, we will fetch its children's children instead.
      filteredNodes.addAll(node.children.expand((e) => e.children));
    } else {
      filteredNodes.add(node);
    }
  }
  final document = Document.blank()
    ..insert(
      [0],
      filteredNodes.map((e) => e.deepCopy()),
    );
  return document;
}

List<Node> _handleSubPageNodes(List<Node> nodes, [bool isCut = false]) {
  final handled = <Node>[];
  for (final node in nodes) {
    handled.add(_handleNode(node, isCut));
  }

  return handled;
}

Node _handleNode(Node node, [bool isCut = false]) {
  if (!isCut) {
    return node.deepCopy();
  }

  final newChildren = node.children.map((child) => _handleNode(child, isCut)).toList();

  if (node.type == SubPageBlockKeys.type) {
    return node.copyWith(
      attributes: {
        ...node.attributes,
        SubPageBlockKeys.wasCopied: !isCut,
        SubPageBlockKeys.wasCut: isCut,
      },
      children: newChildren,
    );
  }

  return node.copyWith(children: newChildren);
}
