import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/custom_copy_command.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/clipboard_selection_snapshot.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/paste_from_image.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/image/common.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/custom_cut_command.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/paste_from_plain_text.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter_test/flutter_test.dart';

EditorState makeState() => EditorState(document: Document.blank()
  ..insert([0], [
    paragraphNode(text: 'سلام', children: [paragraphNode(text: 'فرزند')]),
    paragraphNode(text: 'دوم'),
  ]),
);

void main() {
  test('failed clipboard write cannot delete text', () async {
    final state = makeState();
    addTearDown(state.dispose);
    state.selection = Selection.collapsed(Position(path: [0], offset: 1));
    expect(await cutCurrentSelection(state, (_) async => false), isFalse);
    expect(state.getNodeAtPath([0])!.delta!.toPlainText(), 'سلام');
    expect(state.getNodeAtPath([0,0])!.delta!.toPlainText(), 'فرزند');
  });

  test('delayed clipboard write cannot cut a different selection', () async {
    final state = makeState();
    addTearDown(state.dispose);
    state.selection = Selection.collapsed(Position(path: [0]));
    final result = await cutCurrentSelection(state, (_) async {
      state.selection = Selection.collapsed(Position(path: [1]));
      return true;
    });
    expect(result, isFalse);
    expect(state.document.root.children.length, 2);
  });

  test('block clipboard preserves nested content and full selection', () async {
    final state = makeState();
    addTearDown(state.dispose);
    state.selection = Selection(start: Position(path: [0], offset: 2), end: Position(path: [1], offset: 1));
    state.selectionType = SelectionType.block;
    final data = buildNotionClipboardData(state)!;
    expect(data.plainText, 'سلام\nفرزند\nدوم');
    expect(data.inAppJson, contains('فرزند'));
    expect(await cutCurrentSelection(state, (_) async => true), isTrue);
    expect(state.document.root.children.length, 1);
    expect(state.getNodeAtPath([0])!.delta!.isEmpty, isTrue);
  });

  test('inline cut refuses a parent-to-child range before writing clipboard', () async {
    final state = makeState();
    addTearDown(state.dispose);
    state.selection = Selection(start: Position(path: [0], offset: 1),
      end: Position(path: [0, 0], offset: 2),
    );
    var writes = 0;
    expect(canReplaceClipboardSelection(state), isFalse);
    expect(await cutCurrentSelection(state, (_) async { writes++; return true; }), isFalse);
    expect(writes, 0);
    expect(state.getNodeAtPath([0])!.delta!.toPlainText(), 'سلام');
    expect(state.getNodeAtPath([0, 0])!.delta!.toPlainText(), 'فرزند');
  });

  test('allows a text range spanning adjacent leaf siblings', () {
    final state = EditorState(document: Document.blank()
      ..insert([0], [paragraphNode(text: 'یک'), paragraphNode(text: 'دو')]),
    );
    addTearDown(state.dispose);
    state.selection = Selection(start: Position(path: [0], offset: 1),
      end: Position(path: [1], offset: 1),
    );
    expect(canReplaceClipboardSelection(state), isTrue);
  });

  test('image insertion refuses an old selection and preserves a parent with children', () async {
    final state = EditorState(document: Document.blank()
      ..insert([0], [paragraphNode(children: [paragraphNode(text: 'فرزند')]),
        paragraphNode(text: 'دوم'),
      ]),
    );
    addTearDown(state.dispose);
    final old = Selection.collapsed(Position(path: [1]));
    state.selection = Selection.collapsed(Position(path: [0]));
    expect(await PasteFromImage(state).insertImageNode('example.png', selection: old,
      type: CustomImageType.local,
    ), isFalse,
    );
    expect(await PasteFromImage(state).insertImageNode('example.png', type: CustomImageType.local), isTrue);
    expect(state.getNodeAtPath([0, 0])!.delta!.toPlainText(), 'فرزند');
    expect(state.getNodeAtPath([2])!.delta!.toPlainText(), 'دوم');
  });

  test('plain clipboard normalizes line endings without trimming', () {
    expect(normalizePlainClipboardText('  سلام  \r\n\r\nتب\rآخر '),
      '  سلام  \n\nتب\nآخر ',
    );
  });
}
