import 'package:appflowy/plugins/document/presentation/editor_notification.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/shared_context/shared_context.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'notion_history.dart';

/// Request a history operation on this editor only. Both desktop commands
/// and mobile toolbar use the same path so mention handlers receive undo/redo.
KeyEventResult requestNotionHistory(EditorState state, {required bool redo}) {
  if (!canPerformEditorHistory(state, redo: redo)) return KeyEventResult.ignored;
  final event = redo ? const EditorNotification.redo() : const EditorNotification.undo();
  event.post(editorState: state);
  return KeyEventResult.handled;
}

KeyEventResult _shortcutHistory(EditorState state, {required bool redo}) {
  if (state.isDisposed || !state.editable) return KeyEventResult.ignored;
  final context = state.document.root.context;
  if (context == null || !context.mounted) return KeyEventResult.ignored;
  final shared = context.read<SharedEditorContext>();
  if (shared.coverTitleFocusNode.hasFocus) return KeyEventResult.ignored;
  return requestNotionHistory(state, redo: redo);
}

final CommandShortcutEvent customUndoCommand = CommandShortcutEvent(
  key: 'undo',
  getDescription: () => AppFlowyEditorL10n.current.cmdUndo,
  command: 'ctrl+z',
  macOSCommand: 'cmd+z',
  handler: (state) => _shortcutHistory(state, redo: false),
);

final CommandShortcutEvent customRedoCommand = CommandShortcutEvent(
  key: 'redo',
  getDescription: () => AppFlowyEditorL10n.current.cmdRedo,
  command: 'ctrl+y,ctrl+shift+z',
  macOSCommand: 'cmd+shift+z',
  handler: (state) => _shortcutHistory(state, redo: true),
);
