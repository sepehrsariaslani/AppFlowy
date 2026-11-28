import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/services.dart';

/// Notion-style Cmd/Ctrl+Alt+0–6. Keep these separate from legacy
/// bindings so previously saved shortcuts remain customizable.
final List<CommandShortcutEvent> notionBlockShortcuts = [
  for (var index = 0; index <= 6; index++)
    _blockShortcut(index),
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
};

/// Only convert a single leaf text block. Nested and mixed selections need
/// a separate structural conversion path; never flatten or drop children.
KeyEventResult applyNotionBlockShortcut(EditorState state, int index) {
  final selection = state.selection;
  if (!state.editable || selection == null || index < 0 || index > 6) {
    return KeyEventResult.ignored;
  }
  final nodes = state.getNodesInSelection(selection);
  if (nodes.length != 1) return KeyEventResult.ignored;
  final node = nodes.first;
  if (!_textTypes.contains(node.type) ||
      node.delta == null ||
      node.children.isNotEmpty) {
    return KeyEventResult.ignored;
  }

  final type = switch (index) {
    0 => ParagraphBlockKeys.type,
    1 || 2 || 3 => HeadingBlockKeys.type,
    4 => TodoListBlockKeys.type,
    5 => BulletedListBlockKeys.type,
    _ => NumberedListBlockKeys.type,
  };
  if (node.type == type &&
      (type != HeadingBlockKeys.type ||
          node.attributes[HeadingBlockKeys.level] == index)) {
    return KeyEventResult.handled;
  }

  final attributes = {
    ...node.attributes,
  }
    ..remove(HeadingBlockKeys.level)
    ..remove(TodoListBlockKeys.checked)
    ..remove(NumberedListBlockKeys.number);
  if (type == HeadingBlockKeys.type) {
    attributes[HeadingBlockKeys.level] = index;
  } else if (type == TodoListBlockKeys.type) {
    attributes[TodoListBlockKeys.checked] = false;
  }

  final replacement = node.copyWith(type: type, attributes: attributes);
  final transaction = state.transaction
    ..insertNode(node.path, replacement)
    ..deleteNode(node)
    ..afterSelection = selection;
  state.apply(transaction);
  return KeyEventResult.handled;
}
