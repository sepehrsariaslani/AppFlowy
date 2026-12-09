import 'dart:async';

import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy/shared/clipboard_state.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../actions/notion_block_range.dart';
import '../undo_redo/notion_history.dart';
import 'clipboard_selection_snapshot.dart';
import 'clipboard_service.dart';
import 'custom_copy_command.dart';

final CommandShortcutEvent customCutCommand = CommandShortcutEvent(
  key: 'cut the selected content',
  getDescription: () => AppFlowyEditorL10n.current.cmdCutSelection,
  command: 'ctrl+x',
  macOSCommand: 'cmd+x',
  handler: _cutCommandHandler,
);

final _pendingCuts = <EditorState>{};

CommandShortcutEventHandler _cutCommandHandler = (editorState) {
  if (editorState.isDisposed || !editorState.editable ||
      editorState.selection == null) {
    return KeyEventResult.ignored;
  }
  final context = editorState.document.root.context;
  if (context == null || !context.mounted) return KeyEventResult.ignored;
  if (!_pendingCuts.add(editorState)) return KeyEventResult.handled;

  unawaited(() async {
    try {
      await cutCurrentSelection(
        editorState,
        getIt<ClipboardService>().trySetData,
        canDelete: () => context.mounted,
        onBeforeDelete: () => context.read<ClipboardState>().didCut(),
      );
    } catch (_) {
      Log.error('Unable to cut editor selection');
    } finally {
      _pendingCuts.remove(editorState);
    }
  }());
  return KeyEventResult.handled;
};

/// Copy first; only delete if the write succeeded and the original selection
/// is still unchanged. Block selection cuts full sibling subtrees.
Future<bool> cutCurrentSelection(
  EditorState state,
  Future<bool> Function(ClipboardServiceData) write, {
  bool Function()? canDelete,
  VoidCallback? onBeforeDelete,
}) async {
  if (!state.editable || state.isDisposed) return false;
  final snapshot = ClipboardSelectionSnapshot.capture(state);
  if (snapshot == null) return false;
  final selection = snapshot.selection;
  final blocks = snapshot.type == SelectionType.block || selection.isCollapsed;
  final nodes = ClipboardSelectionSnapshot.selectedNodes(state, selection);
  if (blocks && buildSiblingDeletion(state, nodes) == null) return false;
  if (!blocks && !canReplaceClipboardSelection(state)) return false;
  final data = buildNotionClipboardData(state, isCut: true);
  if (data == null || !await write(data)) return false;

  if (!(canDelete?.call() ?? true) || !snapshot.isCurrent(state)) return false;
  if (blocks) {
    final transaction = buildSiblingDeletion(
      state, ClipboardSelectionSnapshot.selectedNodes(state, selection),
    );
    if (transaction == null) return false;
    onBeforeDelete?.call();
    sealEditorHistory(state);
    await state.apply(transaction, skipHistoryDebounce: true);
    sealEditorHistory(state);
  } else {
    onBeforeDelete?.call();
    await state.deleteSelection(selection);
  }
  return true;
}
