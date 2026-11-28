import 'package:appflowy/plugins/document/presentation/editor_plugins/quote/quote_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/toggle/toggle_block_component.dart';
import 'package:appflowy_editor/appflowy_editor.dart' hide QuoteBlockKeys, quoteNode;
import 'package:appflowy_editor_plugins/appflowy_editor_plugins.dart' show CodeBlockKeys;
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

/// Notion-style Cmd/Ctrl+Alt+0–9. Preserve customized legacy bindings.
final List<CommandShortcutEvent> notionBlockShortcuts = [
  for (var index = 0; index <= 9; index++) _blockShortcut(index),
];

CommandShortcutEvent _blockShortcut(int index) => CommandShortcutEvent(
      key: 'notion.block.$index',
      command: 'ctrl+alt+digit $index',
      macOSCommand: 'cmd+alt+digit $index',
      getDescription: () => 'notionUi.shortcutBlock$index'.tr(),
      handler: (state) => applyNotionBlockShortcut(state, index),
    );

const _textTypes = {
  ParagraphBlockKeys.type,
  HeadingBlockKeys.type,
  TodoListBlockKeys.type,
  BulletedListBlockKeys.type,
  NumberedListBlockKeys.type,
  ToggleListBlockKeys.type,
  CodeBlockKeys.type,
  QuoteBlockKeys.type,
};

/// Return the exact selection the conversion engine can safely replace.
/// Do not flatten nested or mixed structural blocks.
List<Node> notionConvertibleNodes(EditorState state) {
  final selection = state.selection;
  if (state.isDisposed || !state.editable || selection == null) return [];
  final nodes = state.getNodesInSelection(selection.normalized);
  if (nodes.isEmpty || nodes.first.path.isEmpty) return [];
  final first = nodes.first.path;
  final parent = first.sublist(0, first.length - 1);
  for (var i = 0; i < nodes.length; i++) {
    final node = nodes[i];
    final path = node.path;
    if (!_textTypes.contains(node.type) ||
        node.delta == null ||
        node.children.isNotEmpty ||
        path.isEmpty ||
        !listEquals(path.sublist(0, path.length - 1), parent) ||
        path.last != first.last + i) {
      return [];
    }
  }
  return nodes;
}

/// Return a single type only if every selected block has that type and level.
int? notionSelectedBlockType(EditorState state) {
  final nodes = notionConvertibleNodes(state);
  if (nodes.isEmpty) return null;
  int? typeIndex(Node node) => switch (node.type) {
    ParagraphBlockKeys.type => 0,
    HeadingBlockKeys.type => switch (node.attributes[HeadingBlockKeys.level]) {
      1 => 1,
      2 => 2,
      3 => 3,
      _ => null,
    },
    TodoListBlockKeys.type => 4,
    BulletedListBlockKeys.type => 5,
    NumberedListBlockKeys.type => 6,
    ToggleListBlockKeys.type =>
      node.attributes[ToggleListBlockKeys.level] == null ? 7 : null,
    CodeBlockKeys.type => 8,
    QuoteBlockKeys.type => 9,
    _ => null,
  };
  final first = typeIndex(nodes.first);
  return nodes.every((node) => typeIndex(node) == first) ? first : null;
}

/// One transaction means one undo step. Validate again at action time.
KeyEventResult applyNotionBlockShortcut(EditorState state, int index) {
  final selection = state.selection;
  if (selection == null || index < 0 || index > 9) {
    return KeyEventResult.ignored;
  }
  final nodes = notionConvertibleNodes(state);
  if (nodes.isEmpty) return KeyEventResult.ignored;

  final type = switch (index) {
    0 => ParagraphBlockKeys.type,
    1 || 2 || 3 => HeadingBlockKeys.type,
    4 => TodoListBlockKeys.type,
    5 => BulletedListBlockKeys.type,
    6 => NumberedListBlockKeys.type,
    7 => ToggleListBlockKeys.type,
    8 => CodeBlockKeys.type,
    _ => QuoteBlockKeys.type,
  };

  final transaction = state.transaction;
  var changed = false;
  // Reverse order keeps each original path stable; the transaction transforms
  // insert/delete operations against earlier operations.
  for (final node in nodes.reversed) {
    if (node.type == type) {
      if (type == HeadingBlockKeys.type &&
          node.attributes[HeadingBlockKeys.level] != index) {
        transaction.updateNode(node, {HeadingBlockKeys.level: index});
        changed = true;
      } else if (type == ToggleListBlockKeys.type &&
          node.attributes[ToggleListBlockKeys.level] != null) {
        transaction.updateNode(node, {ToggleListBlockKeys.level: null});
        changed = true;
      }
      continue;
    }
    final attributes = {...node.attributes}
      ..remove(HeadingBlockKeys.level)
      ..remove(TodoListBlockKeys.checked)
      ..remove(NumberedListBlockKeys.number)
      ..remove(ToggleListBlockKeys.collapsed);
    if (node.type == CodeBlockKeys.type) attributes.remove(CodeBlockKeys.language);
    if (type == HeadingBlockKeys.type) {
      attributes[HeadingBlockKeys.level] = index;
    } else if (type == TodoListBlockKeys.type) {
      attributes[TodoListBlockKeys.checked] = false;
    } else if (type == ToggleListBlockKeys.type) {
      attributes[ToggleListBlockKeys.collapsed] = false;
    } else if (type == CodeBlockKeys.type) {
      attributes[CodeBlockKeys.language] = null;
    }
    final replacement = node.copyWith(type: type, attributes: attributes);
    transaction
      ..insertNode(node.path, replacement)
      ..deleteNode(node);
    changed = true;
  }
  if (changed) {
    transaction.afterSelection = selection;
    state.apply(transaction);
  }
  return KeyEventResult.handled;
}
