import 'package:appflowy_editor/appflowy_editor.dart';

/// The pinned editor seals a history item *after* applying a transaction.
/// Structural actions also need a boundary before applying it.
void sealEditorHistory(EditorState state) {
  if (state.isDisposed) return;
  final stack = state.undoManager.undoStack;
  if (stack.isNonEmpty) stack.last.seal();
}

bool canPerformEditorHistory(EditorState state, {required bool redo}) {
  if (state.isDisposed || !state.editable) return false;
  final manager = state.undoManager;
  return redo ? manager.redoStack.isNonEmpty : manager.undoStack.isNonEmpty;
}

/// Keep the upstream history and transaction implementation, but preserve
/// pending redo entries when the upstream getUndoHistoryItem clears redoStack
/// while recording a replay. Upstream apply broadcasts synchronously.
bool performEditorHistory(EditorState state, {required bool redo}) {
  if (!canPerformEditorHistory(state, redo: redo)) return false;
  final manager = state.undoManager;
  sealEditorHistory(state);
  if (!redo) {
    manager.undo();
    return true;
  }
  final current = manager.redoStack.pop();
  if (current == null) return false;
  final deferred = [current]..clear();
  while (manager.redoStack.isNonEmpty) {
    deferred.add(manager.redoStack.pop()!);
  }
  manager.redoStack.push(current);
  try {
    manager.redo();
    sealEditorHistory(state);
  } finally {
    for (final item in deferred.reversed) {
      manager.redoStack.push(item);
    }
  }
  return true;
}
