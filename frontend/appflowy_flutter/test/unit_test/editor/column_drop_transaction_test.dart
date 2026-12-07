import 'package:appflowy/plugins/document/presentation/editor_plugins/actions/drag_to_reorder/column_drop_transaction.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter_test/flutter_test.dart';

EditorState makeState(List<Node> nodes) =>
    EditorState(document: Document(root: pageNode(children: nodes)));

void main() {
  test('physical edge mirrors logical order in RTL', () {
    expect(insertColumnBefore(physicalLeft: true, rtl: false), isTrue);
    expect(insertColumnBefore(physicalLeft: true, rtl: true), isFalse);
    expect(insertColumnBefore(physicalLeft: false, rtl: true), isTrue);
  });

  test('moves a range before another block into one new column', () async {
    final state = makeState([
      paragraphNode(text: 'یک', children: [paragraphNode(text: 'فرزند')]),
      paragraphNode(text: 'دو'),
      paragraphNode(text: 'هدف'),
    ]);
    addTearDown(state.dispose);
    final nodes = state.document.root.children;
    final transaction = buildColumnFromRange(
      state, nodes.sublist(0, 2), nodes.last, before: true,
    )!;
    await state.apply(transaction);
    final wrapper = state.getNodeAtPath([0])!;
    expect(wrapper.type, SimpleColumnsBlockKeys.type);
    expect(wrapper.children.length, 2);
    expect(wrapper.children.first.children.length, 2);
    expect(state.getNodeAtPath([0,0,0,0])!.delta!.toPlainText(), 'فرزند');
    expect(state.getNodeAtPath([0,1,0])!.delta!.toPlainText(), 'هدف');
    expect(state.selection!.start.path, [0,0,0]);
    expect(state.selection!.end.path, [0,0,1]);
  });

  test('adds a third column and preserves a vacant source column', () async {
    final state = makeState([simpleColumnsNode(children: [
      simpleColumnNode(ratio: .5, children: [paragraphNode(text: 'انتقال')]),
      simpleColumnNode(ratio: .5, children: [paragraphNode(text: 'هدف')]),
    ],),]);
    addTearDown(state.dispose);
    final move = buildColumnFromRange(
      state, [state.getNodeAtPath([0,0,0])!],
      state.getNodeAtPath([0,1])!, before: false,
    )!;
    await state.apply(move);
    final columns = state.getNodeAtPath([0])!.children;
    expect(columns.length, 3);
    expect(columns.first.children.single.delta!.toPlainText(), '');
    expect(columns.last.children.single.delta!.toPlainText(), 'انتقال');
    expect(columns.map((c) => c.attributes[SimpleColumnBlockKeys.ratio] as num)
        .reduce((a,b) => a+b), closeTo(1, 1e-8),);
  });

  test('rejects a target inside the moved subtree and read-only state', () {
    final state = makeState([
      paragraphNode(children: [paragraphNode(text: 'فرزند')]),
      paragraphNode(text: 'هدف'),
    ]);
    addTearDown(state.dispose);
    final node = state.getNodeAtPath([0])!;
    expect(buildColumnFromRange(state, [node], node.children.first, before: true), isNull);
    state.editable = false;
    expect(buildColumnFromRange(state, [node], state.getNodeAtPath([1])!, before: true), isNull);
  });
}
