import 'package:appflowy/plugins/document/presentation/editor_plugins/shortcuts/notion_structural_shortcuts.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/actions/notion_block_range.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

EditorState makeState() => EditorState(
  document: Document(
    root: pageNode(
      children: [
        paragraphNode(text: 'یک'),
        paragraphNode(text: 'دو', children: [paragraphNode(text: 'فرزند')]),
        paragraphNode(text: 'سه'),
      ],
    ),
  ),
);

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

  test('indent and outdent retain subtree IDs and sibling order', () async {
    final state = makeState();
    addTearDown(state.dispose);
    final node = state.getNodeAtPath([1])!;
    final id = node.id;
    final childId = node.children.first.id;
    final destination = notionNestingSlot(state, [node], outdent: false)!;
    expect(destination, [0, 0]);
    await state.apply(buildSiblingMove(state, [node], destination)!);
    final nested = state.getNodeAtPath([0, 0])!;
    expect(nested.id, id);
    expect(nested.children.first.id, childId);
    final slot = notionNestingSlot(state, [nested], outdent: true)!;
    expect(slot, [1]);
    await state.apply(buildSiblingMove(state, [nested], slot)!);
    expect(state.getNodeAtPath([1])!.id, id);
    expect(state.getNodeAtPath([1, 0])!.id, childId);
  });

  test('first sibling cannot indent, root cannot outdent', () {
    final state = makeState();
    addTearDown(state.dispose);
    final first = state.getNodeAtPath([0])!;
    expect(notionNestingSlot(state, [first], outdent: false), isNull);
    expect(notionNestingSlot(state, [first], outdent: true), isNull);
  });

  test('select all in block mode stays in current sibling scope', () {
    final state = makeState();
    addTearDown(state.dispose);
    state.selection = Selection.collapsed(Position(path: [1]));
    expect(selectAllNotionSiblingBlocks(state), KeyEventResult.ignored);
    expect(nestNotionBlocks(state, outdent: false), KeyEventResult.ignored);
    expect(selectNotionBlocks(state), isTrue);
    expect(selectAllNotionSiblingBlocks(state), KeyEventResult.handled);
    expect(state.selection!.start.path, [0]);
    expect(state.selection!.end.path, [2]);
  });

  test('read-only blocks do not change', () {
    final state = makeState()..editable = false;
    addTearDown(state.dispose);
    state.selection = Selection.collapsed(Position(path: [1]));
    expect(selectNotionBlocks(state), isFalse);
    expect(buildNotionDuplicate(state, [state.getNodeAtPath([1])!]), isNull);
  });
}
