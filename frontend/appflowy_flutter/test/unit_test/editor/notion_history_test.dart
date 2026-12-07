import 'package:appflowy/plugins/document/presentation/editor_notification.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/undo_redo/notion_history.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter_test/flutter_test.dart';

EditorState makeState() => EditorState(document: Document(root: pageNode(children: [
  paragraphNode(text: 'الف'),
],),),);

Future<void> append(EditorState state, String text) async {
  final node = state.getNodeAtPath([0])!;
  final transaction = state.transaction
    ..insertText(node, node.delta!.length, text);
  sealEditorHistory(state);
  await state.apply(transaction, skipHistoryDebounce: true);
}

String content(EditorState state) => state.getNodeAtPath([0])!.delta!.toPlainText();

void main() {
  test('history event is delivered only to its target editor', () {
    final a = makeState(), b = makeState();
    addTearDown(a.dispose);
    addTearDown(b.dispose);
    final first = <EditorNotificationType>[];
    final second = <EditorNotificationType>[];
    void firstListener(EditorNotificationType type) => first.add(type);
    void secondListener(EditorNotificationType type) => second.add(type);
    EditorNotification.addListener(firstListener, editorState: a);
    EditorNotification.addListener(secondListener, editorState: b);
    addTearDown(() {
      EditorNotification.removeListener(firstListener);
      EditorNotification.removeListener(secondListener);
    });
    const EditorNotification.undo().post(editorState: a);
    const EditorNotification.undo().post(editorState: a);
    expect(first, [EditorNotificationType.undo, EditorNotificationType.undo]);
    expect(second, isEmpty);
    EditorNotification.removeListener(firstListener);
    const EditorNotification.redo().post(editorState: a);
    expect(first.length, 2);
    expect(second, isEmpty);
  });

  test('multiple undo and redo keep every history entry', () async {
    final state = makeState();
    addTearDown(state.dispose);
    await append(state, 'ب');
    await append(state, 'ج');
    await append(state, 'د');
    expect(content(state), 'الفبجد');
    expect(performEditorHistory(state, redo: false), isTrue);
    expect(performEditorHistory(state, redo: false), isTrue);
    expect(content(state), 'الفب');
    expect(performEditorHistory(state, redo: true), isTrue);
    expect(content(state), 'الفبج');
    expect(performEditorHistory(state, redo: true), isTrue);
    expect(content(state), 'الفبجد');
  });

  test('read-only undo does not pop history', () async {
    final state = makeState();
    addTearDown(state.dispose);
    await append(state, 'ب');
    state.editable = false;
    expect(performEditorHistory(state, redo: false), isFalse);
    expect(state.undoManager.undoStack.isNonEmpty, isTrue);
    expect(content(state), 'الفب');
  });
}
