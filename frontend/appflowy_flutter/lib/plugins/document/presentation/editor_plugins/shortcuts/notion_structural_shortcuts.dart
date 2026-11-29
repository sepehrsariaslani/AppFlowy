import 'package:appflowy/plugins/document/presentation/editor_notification.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/widgets.dart';

import '../actions/notion_block_range.dart';
import '../undo_redo/notion_history.dart';

final notionStructuralShortcuts = <CommandShortcutEvent>[
  _shortcut('shortcutMoveBlockUp', 'ctrl+shift+arrow up',
    'cmd+shift+arrow up', (state) => moveNotionBlocks(state, down: false)),
  _shortcut('shortcutMoveBlockDown', 'ctrl+shift+arrow down',
    'cmd+shift+arrow down', (state) => moveNotionBlocks(state, down: true)),
  _shortcut('shortcutDuplicateBlock', 'ctrl+shift+d', 'cmd+shift+d',
    duplicateNotionBlocks),
  _shortcut('shortcutExtendBlockUp', 'shift+arrow up', 'shift+arrow up',
    (state) => extendNotionBlockSelection(state, down: false)),
  _shortcut('shortcutExtendBlockDown', 'shift+arrow down', 'shift+arrow down',
    (state) => extendNotionBlockSelection(state, down: true)),
  _shortcut('shortcutIndentBlocks', 'tab', 'tab',
    (state) => nestNotionBlocks(state, outdent: false)),
  _shortcut('shortcutOutdentBlocks', 'shift+tab', 'shift+tab',
    (state) => nestNotionBlocks(state, outdent: true)),
  _shortcut('shortcutSelectSiblingBlocks', 'ctrl+a', 'cmd+a', selectAllNotionSiblingBlocks),
  _shortcut('shortcutDeleteBlock', 'backspace,shift+backspace',
    'backspace,shift+backspace', deleteNotionBlocks),
];

CommandShortcutEvent _shortcut(
  String key, String command, String macOSCommand,
  CommandShortcutEventHandler handler,
) => CommandShortcutEvent(
  key: 'notion.structural.$key',
  command: command,
  macOSCommand: macOSCommand,
  getDescription: () => 'notionUi.$key'.tr(),
  handler: handler,
);

List<Node> _range(EditorState state, {bool allowCaret = false}) {
  final selection = state.selection;
  if (state.isDisposed || !state.editable || selection == null ||
      (state.selectionType != SelectionType.block &&
          !(allowCaret && selection.isCollapsed))) return [];
  final anchor = state.getNodeAtPath(selection.normalized.start.path);
  if (anchor == null) return [];
  final nodes = selectedSiblingBlocks(state, anchor);
  return nodes.every(canMoveBlock) ? nodes : [];
}

Selection _selectionForPaths(Node anchor, Node end) => Selection(
  start: Position(path: anchor.path),
  end: Position(path: end.path, offset: end.delta?.length ?? 1),
);

/// Escape first selects the active block(s). Text selection across independent
/// parents and table internals keeps the existing exit behavior.
bool selectNotionBlocks(EditorState state) {
  final selection = state.selection?.normalized;
  if (state.isDisposed || !state.editable || selection == null ||
      state.selectionType == SelectionType.block ||
      selection.start.path.isEmpty || selection.end.path.isEmpty ||
      !selection.start.path.parent.equals(selection.end.path.parent)) return false;
  final first = state.getNodeAtPath(selection.start.path);
  final last = state.getNodeAtPath(selection.end.path);
  final parent = first?.parent;
  if (first == null || last == null || parent == null ||
      !parent.children.sublist(first.path.last, last.path.last + 1)
          .every(canMoveBlock)) return false;
  state.updateSelectionWithReason(
    _selectionForPaths(first, last),
    customSelectionType: SelectionType.block,
    reason: SelectionUpdateReason.uiEvent,
  );
  return true;
}

KeyEventResult extendNotionBlockSelection(EditorState state, {required bool down}) {
  if (state.selectionType != SelectionType.block) return KeyEventResult.ignored;
  if (_range(state).isEmpty) return KeyEventResult.skipRemainingHandlers;
  final selection = state.selection!;
  final anchor = state.getNodeAtPath(selection.start.path);
  final end = state.getNodeAtPath(selection.end.path);
  final parent = end?.parent;
  if (anchor == null || end == null || parent == null) {
    return KeyEventResult.skipRemainingHandlers;
  }
  final index = end.path.last + (down ? 1 : -1);
  if (index < 0 || index >= parent.children.length) return KeyEventResult.handled;
  final next = parent.children[index];
  if (!canMoveBlock(next)) return KeyEventResult.handled;
  state.updateSelectionWithReason(
    _selectionForPaths(anchor, next),
    reason: SelectionUpdateReason.uiEvent,
    customSelectionType: SelectionType.block,
  );
  return KeyEventResult.handled;
}

KeyEventResult moveNotionBlocks(EditorState state, {required bool down}) {
  // Preserve native Cmd/Ctrl+Shift+Arrow text selection outside block mode.
  if (state.selectionType != SelectionType.block) return KeyEventResult.ignored;
  final nodes = _range(state);
  final slot = adjacentSiblingSlot(nodes, down: down);
  if (slot == null) return KeyEventResult.handled;
  final transaction = buildSiblingMove(state, nodes, slot);
  if (transaction == null) return KeyEventResult.handled;
  sealEditorHistory(state);
  EditorNotification.dragStart().post(editorState: state);
  state.apply(transaction, skipHistoryDebounce: true)
      .whenComplete(() => EditorNotification.dragEnd().post(editorState: state));
  return KeyEventResult.handled;
}

Transaction? buildNotionDuplicate(EditorState state, List<Node> nodes) {
  if (!state.editable || !isLiveSiblingRange(state, nodes) ||
      nodes.any((node) => !canMoveBlock(node))) return null;
  final copies = nodes.map((node) => node.deepCopy()).toList();
  final destination = nodes.last.path.next;
  return state.transaction
    ..insertNodes(destination, copies, deepCopy: false)
    ..customSelectionType = SelectionType.block
    ..afterSelection = Selection(
      start: Position(path: destination),
      end: Position(path: destination.nextNPath(copies.length - 1),
          offset: copies.last.delta?.length ?? 1),
    );
}

KeyEventResult duplicateNotionBlocks(EditorState state) {
  final nodes = _range(state, allowCaret: true);
  final transaction = buildNotionDuplicate(state, nodes);
  if (transaction == null) {
    return state.selectionType == SelectionType.block
        ? KeyEventResult.handled : KeyEventResult.ignored;
  }
  sealEditorHistory(state);
  EditorNotification.paste().post(editorState: state);
  state.apply(transaction, skipHistoryDebounce: true);
  return KeyEventResult.handled;
}

KeyEventResult deleteNotionBlocks(EditorState state) {
  if (state.selectionType != SelectionType.block) return KeyEventResult.ignored;
  final deletion = buildSiblingDeletion(state, _range(state));
  if (deletion != null) {
    deletion.customSelectionType = SelectionType.inline;
    sealEditorHistory(state);
    state.apply(deletion, skipHistoryDebounce: true);
  }
  return KeyEventResult.handled;
}

/// Respect native typing, code indentation and table navigation outside block mode.
KeyEventResult nestNotionBlocks(EditorState state, {required bool outdent}) {
  if (state.isDisposed || state.selectionType != SelectionType.block) {
    return KeyEventResult.ignored;
  }
  final nodes = _range(state);
  final destination = notionNestingSlot(state, nodes, outdent: outdent);
  if (destination == null) return KeyEventResult.handled;
  final transaction = buildSiblingMove(state, nodes, destination);
  if (transaction == null) return KeyEventResult.handled;
  sealEditorHistory(state);
  EditorNotification.dragStart().post(editorState: state);
  state.apply(transaction, skipHistoryDebounce: true)
      .whenComplete(() => EditorNotification.dragEnd().post(editorState: state));
  return KeyEventResult.handled;
}

/// Ctrl/Cmd+A in block mode selects only the current sibling scope; normal
/// inline Ctrl/Cmd+A remains owned by the editor's text-selection command.
KeyEventResult selectAllNotionSiblingBlocks(EditorState state) {
  if (state.isDisposed || state.selectionType != SelectionType.block) {
    return KeyEventResult.ignored;
  }
  final nodes = _range(state);
  if (nodes.isEmpty) return KeyEventResult.handled;
  final parent = nodes.first.parent;
  if (parent == null || parent.children.isEmpty ||
      !parent.children.every(canMoveBlock)) return KeyEventResult.handled;
  state.updateSelectionWithReason(
    _selectionForPaths(parent.children.first, parent.children.last),
    customSelectionType: SelectionType.block,
    reason: SelectionUpdateReason.uiEvent,
  );
  return KeyEventResult.handled;
}
