import 'package:appflowy/plugins/document/presentation/editor_plugins/actions/notion_block_range.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter_test/flutter_test.dart';

EditorState makeState() => EditorState(document: Document.blank()
  ..insert([0], [
    paragraphNode(text: 'یک'),
    paragraphNode(text: 'دو', children: [paragraphNode(text: 'فرزند')]),
    paragraphNode(text: 'سه'),
    paragraphNode(text: 'چهار'),
  ]),);

void main() {
  test('moves a sibling range down in a single transaction with IDs', () async {
    final state = makeState();
    addTearDown(state.dispose);
    final original = state.document.root.children.toList();
    state.selection = Selection(start: Position(path: [1]), end: Position(path: [2], offset: 2));
    state.selectionType = SelectionType.block;
    final nodes = selectedSiblingBlocks(state, original[1]);
    expect(nodes.map((n) => n.id), [original[1].id, original[2].id]);
    final childId = nodes.first.children.first.id;
    final slot = adjacentSiblingSlot(nodes, down: true)!;
    final move = buildSiblingMove(state, nodes, slot)!;
    expect(move.operations.length, 2);
    await state.apply(move, skipHistoryDebounce: true);
    expect(state.document.root.children.map((n) => n.id),
      [original[0].id, original[3].id, original[1].id, original[2].id],);
    expect(state.getNodeAtPath([2, 0])!.id, childId);
    expect(state.selection!.start.path, [2]);
    expect(state.selection!.end.path, [3]);
    expect(state.selectionType, SelectionType.block);
  });

  test('rejects no-op, descendant and read-only destinations', () {
    final state = makeState();
    addTearDown(state.dispose);
    final node = state.getNodeAtPath([1])!;
    expect(buildSiblingMove(state, [node], [1]), isNull);
    expect(buildSiblingMove(state, [node], [2]), isNull);
    expect(buildSiblingMove(state, [node], [1, 0]), isNull);
    state.editable = false;
    expect(buildSiblingMove(state, [node], [0]), isNull);
  });

  test('cross-parent selection does not flatten children', () {
    final state = makeState();
    addTearDown(state.dispose);
    state.selection = Selection(start: Position(path: [1, 0]), end: Position(path: [2], offset: 1));
    state.selectionType = SelectionType.block;
    expect(selectedSiblingBlocks(state, state.getNodeAtPath([2])!), isEmpty);
  });

  test('moves a leaf into a different sibling subtree', () async {
    final state = makeState();
    addTearDown(state.dispose);
    final node = state.getNodeAtPath([0])!;
    final id = node.id;
    final move = buildSiblingMove(state, [node], [1, 0])!;
    await state.apply(move, skipHistoryDebounce: true);
    expect(state.getNodeAtPath([0, 0])!.id, id);
    expect(state.getNodeAtPath([0, 1])!.delta!.toPlainText(), 'فرزند');
  });
}
