import 'package:appflowy/plugins/document/presentation/editor_plugins/shortcuts/notion_structural_shortcuts.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

EditorState makeState() => EditorState(document: Document(root: pageNode(children: [
  paragraphNode(text: 'یک'),
  paragraphNode(text: 'دو', children: [paragraphNode(text: 'فرزند')]),
  paragraphNode(text: 'سه'),
])));

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('text arrow shortcuts remain native outside block mode', () {
    final state = makeState();
    addTearDown(state.dispose);
    state.selection = Selection.collapsed(Position(path: [1], offset: 1));
    expect(moveNotionBlocks(state, down: true), KeyEventResult.ignored);
    expect(extendNotionBlockSelection(state, down: false), KeyEventResult.ignored);
  });

  test('escape selects the whole block and shift extends in both directions', () {
    final state = makeState();
    addTearDown(state.dispose);
    state.selection = Selection.collapsed(Position(path: [1], offset: 1));
    expect(selectNotionBlocks(state), isTrue);
    expect(state.selectionType, SelectionType.block);
    expect(extendNotionBlockSelection(state, down: false), KeyEventResult.handled);
    expect(state.selection!.start.path, [1]);
    expect(state.selection!.end.path, [0]);
    expect(extendNotionBlockSelection(state, down: true), KeyEventResult.handled);
    expect(state.selection!.end.path, [1]);
  });

  test('duplicate subtree with new IDs and select the copy', () async {
    final state = makeState();
    addTearDown(state.dispose);
    final node = state.getNodeAtPath([1])!;
    final transaction = buildNotionDuplicate(state, [node])!;
    await state.apply(transaction);
    final copy = state.getNodeAtPath([2])!;
    expect(copy.id, isNot(node.id));
    expect(copy.children.first.id, isNot(node.children.first.id));
    expect(copy.children.first.delta!.toPlainText(), 'فرزند');
    expect(state.selection!.start.path, [2]);
  });

  test('delete shortcut removes whole selection not only first block', () async {
    final state = makeState();
    addTearDown(state.dispose);
    state.selection = Selection(start: Position(path: [0]), end: Position(path: [1]));
    state.selectionType = SelectionType.block;
    expect(deleteNotionBlocks(state), KeyEventResult.handled);
    expect(state.document.root.children.length, 1);
    expect(state.document.root.children.single.delta!.toPlainText(), 'سه');
  });

  test('read-only blocks do not change', () {
    final state = makeState()..editable = false;
    addTearDown(state.dispose);
    state.selection = Selection.collapsed(Position(path: [1]));
    expect(selectNotionBlocks(state), isFalse);
    expect(buildNotionDuplicate(state, [state.getNodeAtPath([1])!]), isNull);
  });
}
