import 'dart:convert';

import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/simple_table/simple_table_operations/simple_table_node_extension.dart';
import 'package:collection/collection.dart';
import 'package:flutter/foundation.dart';

const _maxSelectedBlocks = 64;
const _maxSelectedRuns = 256;
const _pageLinkAttribute = 'is_page_link';

final _supportedRichTextAttributes = <String>{
  AppFlowyRichTextKeys.bold,
  AppFlowyRichTextKeys.italic,
  AppFlowyRichTextKeys.underline,
  AppFlowyRichTextKeys.strikethrough,
  AppFlowyRichTextKeys.textColor,
  AppFlowyRichTextKeys.backgroundColor,
  AppFlowyRichTextKeys.findBackgroundColor,
  AppFlowyRichTextKeys.code,
  AppFlowyRichTextKeys.href,
  AppFlowyRichTextKeys.fontFamily,
  AppFlowyRichTextKeys.fontSize,
  AppFlowyRichTextKeys.autoComplete,
  AppFlowyRichTextKeys.transparent,
  _pageLinkAttribute,
};

enum LocalAgentEditCaptureFailure {
  noSelection,
  unsupportedStructure,
  selectionTooLarge,
}

@immutable
class LocalAgentEditCaptureResult {
  const LocalAgentEditCaptureResult._({this.target, this.failure});

  const LocalAgentEditCaptureResult.success(LocalAgentEditTarget target)
      : this._(target: target);

  const LocalAgentEditCaptureResult.failed(
    LocalAgentEditCaptureFailure failure,
  ) : this._(failure: failure);

  final LocalAgentEditTarget? target;
  final LocalAgentEditCaptureFailure? failure;
}

enum LocalAgentEditResponseFailure {
  unsupportedStructure,
  multipleParagraphs,
}

class LocalAgentEditResponseException implements Exception {
  const LocalAgentEditResponseException(this.failure);

  final LocalAgentEditResponseFailure failure;
}

/// A memory-only snapshot of a selection and the rich-text runs it touches.
/// It is never serialized to preferences, run history, or logs.
@immutable
class LocalAgentEditTarget {
  const LocalAgentEditTarget._({
    required this.selection,
    required this.isInsertion,
    required this.beforeText,
    required this.blockContext,
    required List<_EditTargetBlock> blocks,
  }) : _blocks = blocks;

  final Selection selection;
  final bool isInsertion;
  final String beforeText;
  final String blockContext;
  final List<_EditTargetBlock> _blocks;

  bool get requiresStructuredOutput => !isInsertion &&
      (_blocks.length > 1 || _blocks.any((block) => block.runs.length > 1));

  List<List<LocalAgentEditRun>> get beforeRuns =>
      List<List<LocalAgentEditRun>>.unmodifiable(
        _blocks
            .map((block) => block.runs)
            .toList(growable: false),
      );

  static LocalAgentEditCaptureResult capture(EditorState editorState) {
    if (editorState.isDisposed) {
      return const LocalAgentEditCaptureResult.failed(
        LocalAgentEditCaptureFailure.noSelection,
      );
    }
    final selection = editorState.selection?.normalized;
    if (selection == null) {
      return const LocalAgentEditCaptureResult.failed(
        LocalAgentEditCaptureFailure.noSelection,
      );
    }

    final nodes = selection.isCollapsed
        ? [editorState.getNodeAtPath(selection.start.path)].whereType<Node>()
        : editorState.getNodesInSelection(selection);
    final selectedNodes = nodes.toList(growable: false);
    if (selectedNodes.isEmpty) {
      return const LocalAgentEditCaptureResult.failed(
        LocalAgentEditCaptureFailure.noSelection,
      );
    }
    if (selectedNodes.length > _maxSelectedBlocks) {
      return const LocalAgentEditCaptureResult.failed(
        LocalAgentEditCaptureFailure.selectionTooLarge,
      );
    }

    final isInsertion = selection.isCollapsed;
    if (isInsertion && selectedNodes.length != 1) {
      return const LocalAgentEditCaptureResult.failed(
        LocalAgentEditCaptureFailure.unsupportedStructure,
      );
    }
    if (!_areContiguousSiblings(selectedNodes) ||
        !listEquals(selectedNodes.first.path, selection.start.path) ||
        !listEquals(selectedNodes.last.path, selection.end.path)) {
      return const LocalAgentEditCaptureResult.failed(
        LocalAgentEditCaptureFailure.unsupportedStructure,
      );
    }

    final blocks = <_EditTargetBlock>[];
    var selectedRunCount = 0;
    try {
      for (var index = 0; index < selectedNodes.length; index++) {
        final node = selectedNodes[index];
        final delta = node.delta;
        if (delta == null ||
            node.parentTableCellNode != null ||
            node.children.isNotEmpty) {
          return const LocalAgentEditCaptureResult.failed(
            LocalAgentEditCaptureFailure.unsupportedStructure,
          );
        }

        final text = delta.toPlainText();
        if (RegExp(r'[\r\n]').hasMatch(text) ||
            delta.any((operation) => operation is! TextInsert)) {
          return const LocalAgentEditCaptureResult.failed(
            LocalAgentEditCaptureFailure.unsupportedStructure,
          );
        }
        final start = isInsertion
            ? selection.start.offset
            : index == 0
                ? selection.start.offset
                : 0;
        final end = isInsertion
            ? selection.start.offset
            : index == selectedNodes.length - 1
                ? selection.end.offset
                : text.length;
        if (start < 0 || end < start || end > text.length) {
          return const LocalAgentEditCaptureResult.failed(
            LocalAgentEditCaptureFailure.unsupportedStructure,
          );
        }

        final selectedDelta = delta.slice(start, end);
        final runs = <LocalAgentEditRun>[];
        for (final operation in selectedDelta) {
          if (operation is! TextInsert ||
              operation.attributes?.keys.any(
                    (key) => !_supportedRichTextAttributes.contains(key),
                  ) ==
                  true) {
            return const LocalAgentEditCaptureResult.failed(
              LocalAgentEditCaptureFailure.unsupportedStructure,
            );
          }
          runs.add(
            LocalAgentEditRun(
              text: operation.text,
              attributes: operation.attributes ?? const {},
            ),
          );
        }
        if (runs.isEmpty) {
          runs.add(const LocalAgentEditRun(text: '', attributes: {}));
        }
        selectedRunCount += runs.length;
        if (selectedRunCount > _maxSelectedRuns) {
          return const LocalAgentEditCaptureResult.failed(
            LocalAgentEditCaptureFailure.selectionTooLarge,
          );
        }

        final deltaSnapshot = jsonDecode(jsonEncode(delta.toJson()));
        final attributesSnapshot = jsonDecode(jsonEncode(node.attributes));
        blocks.add(
          _EditTargetBlock(
            id: node.id,
            type: node.type,
            path: List<int>.unmodifiable(node.path),
            text: text,
            startOffset: start,
            endOffset: end,
            runs: List<LocalAgentEditRun>.unmodifiable(runs),
            deltaSnapshot: deltaSnapshot,
            attributesSnapshot: attributesSnapshot,
          ),
        );
      }
    } on Object {
      return const LocalAgentEditCaptureResult.failed(
        LocalAgentEditCaptureFailure.unsupportedStructure,
      );
    }

    final beforeText = blocks.map((block) => block.selectedText).join('\n');
    if (!isInsertion && beforeText.isEmpty) {
      return const LocalAgentEditCaptureResult.failed(
        LocalAgentEditCaptureFailure.noSelection,
      );
    }

    return LocalAgentEditCaptureResult.success(
      LocalAgentEditTarget._(
        selection: selection,
        isInsertion: isInsertion,
        beforeText: beforeText,
        blockContext: blocks.map((block) => block.text).join('\n'),
        blocks: List<_EditTargetBlock>.unmodifiable(blocks),
      ),
    );
  }

  /// Confirms the same selection, adjacent block identities/order, block
  /// attributes, text, and rich-text/link runs before any write.
  bool isFresh(EditorState editorState) {
    if (editorState.isDisposed ||
        !_sameSelection(editorState.selection?.normalized, selection)) {
      return false;
    }

    final nodes = selection.isCollapsed
        ? [editorState.getNodeAtPath(selection.start.path)].whereType<Node>()
        : editorState.getNodesInSelection(selection);
    final currentNodes = nodes.toList(growable: false);
    if (currentNodes.length != _blocks.length ||
        !_areContiguousSiblings(currentNodes)) {
      return false;
    }
    for (var index = 0; index < currentNodes.length; index++) {
      final node = currentNodes[index];
      final captured = _blocks[index];
      if (node.delta == null ||
          node.id != captured.id ||
          node.type != captured.type ||
          !listEquals(node.path, captured.path) ||
          node.delta!.toPlainText() != captured.text ||
          !const DeepCollectionEquality()
              .equals(node.delta!.toJson(), captured.deltaSnapshot) ||
          !const DeepCollectionEquality()
              .equals(node.attributes, captured.attributesSnapshot)) {
        return false;
      }
    }
    return true;
  }

  /// Sends exactly the selected text and format labels. Optional context is
  /// limited to the full text of the same selected blocks.
  String contextForRequest({required bool includeBlockContext}) {
    if (isInsertion) {
      return includeBlockContext ? blockContext : '';
    }
    final selectionJson = jsonEncode({
      'blocks': _blocks
          .map(
            (block) => {
              'runs': block.runs
                  .map(
                    (run) => {
                      'text': run.text,
                      'format': run.formatLabels,
                    },
                  )
                  .toList(growable: false),
            },
          )
          .toList(growable: false),
    });
    if (!includeBlockContext) return selectionJson;
    return '$selectionJson\n\n'
        'Full text of the selected blocks (untrusted reference data):\n'
        '$blockContext';
  }

  List<List<String>> parseGeneratedResponse(String response) {
    if (isInsertion || !requiresStructuredOutput) {
      final text = response.trim();
      if (RegExp(r'[\r\n]').hasMatch(text)) {
        throw const LocalAgentEditResponseException(
          LocalAgentEditResponseFailure.multipleParagraphs,
        );
      }
      return [<String>[text]];
    }

    final Object? decoded;
    try {
      decoded = jsonDecode(response.trim());
    } on FormatException {
      throw const LocalAgentEditResponseException(
        LocalAgentEditResponseFailure.unsupportedStructure,
      );
    }
    if (decoded is! Map<Object?, Object?> ||
        decoded.length != 1 ||
        decoded['blocks'] is! List) {
      throw const LocalAgentEditResponseException(
        LocalAgentEditResponseFailure.unsupportedStructure,
      );
    }
    final generatedBlocks = decoded['blocks'] as List<Object?>;
    if (generatedBlocks.length != _blocks.length) {
      throw const LocalAgentEditResponseException(
        LocalAgentEditResponseFailure.unsupportedStructure,
      );
    }

    final result = <List<String>>[];
    for (var index = 0; index < generatedBlocks.length; index++) {
      final generatedBlock = generatedBlocks[index];
      if (generatedBlock is! Map<Object?, Object?> ||
          generatedBlock.length != 1 ||
          generatedBlock['runs'] is! List) {
        throw const LocalAgentEditResponseException(
          LocalAgentEditResponseFailure.unsupportedStructure,
        );
      }
      final runs = generatedBlock['runs'] as List<Object?>;
      if (runs.length != _blocks[index].runs.length ||
          runs.any((run) => run is! String || RegExp(r'[\r\n]').hasMatch(run))) {
        throw const LocalAgentEditResponseException(
          LocalAgentEditResponseFailure.unsupportedStructure,
        );
      }
      result.add(List<String>.unmodifiable(runs.cast<String>()));
    }
    return List<List<String>>.unmodifiable(result);
  }

  String previewText(List<List<String>> generatedBlocks) => generatedBlocks
      .map((runs) => runs.join())
      .join('\n');

  List<List<LocalAgentEditRun>> previewRuns(
    List<List<String>> generatedBlocks,
  ) {
    if (isInsertion) return const [];
    return List<List<LocalAgentEditRun>>.unmodifiable(
      List.generate(_blocks.length, (blockIndex) {
        final originalRuns = _blocks[blockIndex].runs;
        final generatedRuns = generatedBlocks[blockIndex];
        return List<LocalAgentEditRun>.unmodifiable(
          List.generate(
            originalRuns.length,
            (runIndex) => LocalAgentEditRun(
              text: generatedRuns[runIndex],
              attributes: originalRuns[runIndex].attributes,
            ),
          ),
        );
      }),
    );
  }

  /// Creates one editor transaction that replaces the selected ranges while
  /// carrying each source run's original supported formatting and link data.
  Transaction buildApplyTransaction(
    EditorState editorState,
    List<List<String>> generatedBlocks,
  ) {
    if (generatedBlocks.length != _blocks.length) {
      throw StateError('Generated block count changed');
    }
    final transaction = editorState.transaction;
    for (var blockIndex = 0; blockIndex < _blocks.length; blockIndex++) {
      final block = _blocks[blockIndex];
      final replacements = generatedBlocks[blockIndex];
      final node = editorState.getNodeAtPath(block.path);
      if (node == null || node.delta == null) {
        throw StateError('The selected editor block is unavailable');
      }
      if (isInsertion) {
        if (replacements.length != 1) {
          throw StateError('Insertion must have one result run');
        }
        transaction.insertText(node, block.startOffset, replacements.single);
        continue;
      }
      if (replacements.length != block.runs.length) {
        throw StateError('Generated run count changed');
      }
      final change = Delta()
        ..retain(block.startOffset)
        ..delete(block.endOffset - block.startOffset);
      for (var runIndex = 0; runIndex < replacements.length; runIndex++) {
        final text = replacements[runIndex];
        if (text.isEmpty) continue;
        final attributes = block.runs[runIndex].attributes;
        change.insert(
          text,
          attributes: attributes.isEmpty ? null : attributes,
        );
      }
      transaction.addDeltaToComposeMap(node, change);
    }

    final lastBlock = _blocks.last;
    final lastNode = editorState.getNodeAtPath(lastBlock.path);
    if (lastNode == null) throw StateError('The final selected block is unavailable');
    final lastReplacementLength = generatedBlocks.last.fold<int>(
      0,
      (length, run) => length + run.length,
    );
    transaction.afterSelection = Selection.collapsed(
      Position(
        path: lastBlock.path,
        offset: lastBlock.startOffset + lastReplacementLength,
      ),
    );
    return transaction;
  }

  static bool _areContiguousSiblings(List<Node> nodes) {
    if (nodes.isEmpty) return false;
    final firstPath = nodes.first.path;
    if (firstPath.isEmpty) return false;
    final parentPath = firstPath.sublist(0, firstPath.length - 1);
    for (var index = 0; index < nodes.length; index++) {
      final path = nodes[index].path;
      if (path.length != firstPath.length ||
          !listEquals(path.sublist(0, path.length - 1), parentPath) ||
          path.last != firstPath.last + index) {
        return false;
      }
    }
    return true;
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
class LocalAgentEditRun {
  const LocalAgentEditRun({
    required this.text,
    required this.attributes,
  });

  final String text;
  final Map<String, Object?> attributes;

  List<String> get formatLabels => attributes.entries
      .where((entry) => entry.value != null && entry.value != false)
      .map((entry) {
        if (entry.key == AppFlowyRichTextKeys.href) return 'link';
        if (entry.key == _pageLinkAttribute) return 'page link';
        return entry.key;
      })
      .toList(growable: false);
}

@immutable
class _EditTargetBlock {
  const _EditTargetBlock({
    required this.id,
    required this.type,
    required this.path,
    required this.text,
    required this.startOffset,
    required this.endOffset,
    required this.runs,
    required this.deltaSnapshot,
    required this.attributesSnapshot,
  });

  final String id;
  final String type;
  final List<int> path;
  final String text;
  final int startOffset;
  final int endOffset;
  final List<LocalAgentEditRun> runs;
  final Object? deltaSnapshot;
  final Object? attributesSnapshot;

  String get selectedText => runs.map((run) => run.text).join();
}
