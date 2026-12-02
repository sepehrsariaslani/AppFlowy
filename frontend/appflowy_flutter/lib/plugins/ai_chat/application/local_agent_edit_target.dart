import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter/foundation.dart';

/// A memory-only snapshot of the editor target for one reviewed AI edit.
///
/// The snapshot stores only the blocks touched by the selection. It is never
/// serialized or added to agent run history.
@immutable
class LocalAgentEditTarget {
  const LocalAgentEditTarget._({
    required this.selection,
    required this.isInsertion,
    required this.beforeText,
    required this.paragraphContext,
    required this._blocks,
  });

  final Selection selection;
  final bool isInsertion;
  final String beforeText;
  final String paragraphContext;
  final List<_EditTargetBlock> _blocks;

  static LocalAgentEditTarget? capture(EditorState editorState) {
    if (editorState.isDisposed) return null;
    final selection = editorState.selection?.normalized;
    if (selection == null) return null;

    final nodes = selection.isCollapsed
        ? [editorState.getNodeAtPath(selection.start.path)].whereType<Node>()
        : editorState.getNodesInSelection(selection);
    final selectedNodes = nodes.toList(growable: false);
    if (selectedNodes.length != 1 ||
        selectedNodes.any((node) =>
            node.delta == null || node.parentTableCellNode != null)) {
      return null;
    }
    if (!selection.isCollapsed &&
        !listEquals(selection.start.path, selection.end.path)) {
      return null;
    }

    final blocks = selectedNodes
        .map(
          (node) => _EditTargetBlock(
            id: node.id,
            path: List<int>.unmodifiable(node.path),
            text: node.delta!.toPlainText(),
          ),
        )
        .toList(growable: false);
    if (!_positionsFit(selection, blocks)) return null;

    final isInsertion = selection.isCollapsed;
    final selectedText = isInsertion ? '' : _selectedText(selection, blocks);
    if (!isInsertion && selectedText.isEmpty) return null;

    return LocalAgentEditTarget._(
      selection: selection,
      isInsertion: isInsertion,
      beforeText: selectedText,
      paragraphContext: blocks.map((block) => block.text).join('\n'),
      _blocks: blocks,
    );
  }

  /// Confirms that the exact selection, block identities, paths, and content
  /// captured before generation are still current before a write.
  bool isFresh(EditorState editorState) {
    if (editorState.isDisposed ||
        !_sameSelection(editorState.selection?.normalized, selection)) {
      return false;
    }

    final nodes = selection.isCollapsed
        ? [editorState.getNodeAtPath(selection.start.path)].whereType<Node>()
        : editorState.getNodesInSelection(selection);
    final currentNodes = nodes.toList(growable: false);
    if (currentNodes.length != _blocks.length) return false;
    for (var index = 0; index < currentNodes.length; index++) {
      final node = currentNodes[index];
      final captured = _blocks[index];
      if (node.delta == null ||
          node.id != captured.id ||
          !listEquals(node.path, captured.path) ||
          node.delta!.toPlainText() != captured.text) {
        return false;
      }
    }
    return isInsertion || _selectedText(selection, _blocks) == beforeText;
  }

  String contextForRequest({required bool includeParagraphContext}) {
    if (isInsertion) {
      return includeParagraphContext ? paragraphContext : '';
    }
    if (!includeParagraphContext) return beforeText;
    return 'Selected text to replace:\n$beforeText\n\n'
        'Affected paragraph context:\n$paragraphContext';
  }

  static bool _positionsFit(
    Selection selection,
    List<_EditTargetBlock> blocks,
  ) {
    if (blocks.first.path.length != selection.start.path.length ||
        !listEquals(blocks.first.path, selection.start.path) ||
        !listEquals(blocks.last.path, selection.end.path)) {
      return false;
    }
    for (var index = 0; index < blocks.length; index++) {
      final block = blocks[index];
      final start = index == 0 ? selection.start.offset : 0;
      final end = index == blocks.length - 1
          ? selection.end.offset
          : block.text.length;
      if (start < 0 || end < start || end > block.text.length) return false;
    }
    return true;
  }

  static String _selectedText(
    Selection selection,
    List<_EditTargetBlock> blocks,
  ) {
    final parts = <String>[];
    for (var index = 0; index < blocks.length; index++) {
      final block = blocks[index];
      final start = index == 0 ? selection.start.offset : 0;
      final end = index == blocks.length - 1
          ? selection.end.offset
          : block.text.length;
      parts.add(block.text.substring(start, end));
    }
    return parts.join('\n');
  }

  static bool _sameSelection(Selection? current, Selection captured) {
    if (current == null) return false;
    return current.isCollapsed == captured.isCollapsed &&
        current.start.offset == captured.start.offset &&
        current.end.offset == captured.end.offset &&
        listEquals(current.start.path, captured.start.path) &&
        listEquals(current.end.path, captured.end.path);
  }
}

@immutable
class _EditTargetBlock {
  const _EditTargetBlock({
    required this.id,
    required this.path,
    required this.text,
  });

  final String id;
  final List<int> path;
  final String text;
}
