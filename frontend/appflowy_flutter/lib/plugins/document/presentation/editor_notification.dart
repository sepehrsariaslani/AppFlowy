import 'package:flutter/foundation.dart';

import 'package:appflowy_editor/appflowy_editor.dart';

enum EditorNotificationType {
  none,
  undo,
  redo,
  exitEditing,
  paste,
  dragStart,
  dragEnd,
  turnInto,
}

class EditorNotification {
  const EditorNotification({required this.type});

  const EditorNotification.undo() : type = EditorNotificationType.undo;
  const EditorNotification.redo() : type = EditorNotificationType.redo;
  const EditorNotification.exitEditing() : type = EditorNotificationType.exitEditing;
  const EditorNotification.paste() : type = EditorNotificationType.paste;
  const EditorNotification.dragStart() : type = EditorNotificationType.dragStart;
  const EditorNotification.dragEnd() : type = EditorNotificationType.dragEnd;
  const EditorNotification.turnInto() : type = EditorNotificationType.turnInto;

  static final _listeners =
      <ValueChanged<EditorNotificationType>, EditorState?>{};

  final EditorNotificationType type;

  /// Target editor-specific events. Legacy unscoped history requests are
  /// delivered only when there is one unambiguous active editor.
  void post({EditorState? editorState}) {
    if (editorState?.isDisposed == true) return;
    var target = editorState;
    if (target == null &&
        (type == EditorNotificationType.undo || type == EditorNotificationType.redo)) {
      final editors = _listeners.values.whereType<EditorState>()
          .where((state) => !state.isDisposed && state.editable).toSet();
      if (editors.length == 1) {
        target = editors.single;
      } else {
        final active = editors.where((state) => state.selection != null).toList();
        if (active.length != 1) return;
        target = active.single;
      }
    }
    for (final entry in _listeners.entries.toList()) {
      if (!_listeners.containsKey(entry.key)) continue;
      final owner = entry.value;
      if (owner?.isDisposed == true) continue;
      if (target != null && owner != null && !identical(owner, target)) continue;
      entry.key(type);
    }
  }

  static void addListener(
    ValueChanged<EditorNotificationType> listener, {
    EditorState? editorState,
  }) {
    _listeners[listener] = editorState;
  }

  static void removeListener(ValueChanged<EditorNotificationType> listener) {
    _listeners.remove(listener);
  }

  static void dispose() => _listeners.clear();
}
