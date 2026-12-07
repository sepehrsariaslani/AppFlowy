import 'package:appflowy/plugins/document/presentation/document_discussion_navigation.dart';
import 'package:appflowy/plugins/document/application/discussion_text_anchor.dart';
import 'package:appflowy/plugins/document/presentation/document_discussion_highlight.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/toggle/toggle_block_component.dart' as app_toggle;
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/material.dart';

Node block(String id, {List<Node> children = const []}) =>
    Node(id: id, type: 'paragraph', children: children);

void main() {
  testWidgets('highlight geometry is scoped to the exact rendered viewport', (tester) async {
    final viewport = GlobalKey();
    final block = GlobalKey();
    final unrelated = GlobalKey();
    await tester.pumpWidget(MaterialApp(
      home: Align(
        alignment: Alignment.topLeft,
        child: Row(
          children: [
            SizedBox(
              key: viewport,
              width: 200,
              height: 100,
              child: Align(
                alignment: Alignment.topLeft,
                child: Padding(
                  padding: const EdgeInsets.only(left: 20, top: 10),
                  child: SizedBox(key: block, width: 80, height: 30),
                ),
              ),
            ),
            SizedBox(key: unrelated, width: 80, height: 30),
          ],
        ),
      ),
    ),);
    final box = tester.renderObject<RenderBox>(find.byKey(block));
    final host = tester.renderObject<RenderBox>(find.byKey(viewport));
    final other = tester.renderObject<RenderBox>(find.byKey(unrelated));
    expect(discussionHighlightRect(box, host), const Rect.fromLTWH(20, 10, 80, 30));
    expect(discussionHighlightRect(other, host), isNull);
    expect(discussionTextHighlightRects(box, host, [
      const Rect.fromLTWH(5, 2, 20, 12),
      const Rect.fromLTWH(65, 20, 40, 15),
      const Rect.fromLTWH(90, 0, 10, 10),
    ]), [const Rect.fromLTWH(25, 12, 20, 12), const Rect.fromLTWH(85, 30, 15, 10)],);
    expect(discussionTextHighlightRects(other, host, [const Rect.fromLTWH(0, 0, 10, 10)]), isEmpty);
    expect(discussionHighlightRect(host, host), isNull);
    await tester.pumpWidget(const SizedBox());
    expect(discussionHighlightRect(box, host), isNull);
  });

  test('text highlight uses saved range without changing editor selection', () {
    final node = Node(id: 'target', type: 'paragraph',
      attributes: {'delta': [{'insert': 'سلام دنیا'}]},);
    final editor = EditorState(document: Document(root: Node(type: 'page', children: [node])));
    final anchor = DiscussionTextAnchor.capture(blockType: 'paragraph', text: 'سلام دنیا', start: 5, end: 9)!;
    final original = editor.selection;
    final target = DiscussionBlockHighlightTarget(node: node, editor: editor,
      isCurrent: () => true, textAnchor: anchor,);
    expect(target.textSelection?.start.offset, 5);
    expect(target.textSelection?.end.offset, 9);
    expect(editor.selection, original);
    final stale = DiscussionBlockHighlightTarget(node: node, editor: editor,
      isCurrent: () => true, textAnchor: DiscussionTextAnchor.capture(
        blockType: 'paragraph', text: 'سلام زمین', start: 5, end: 9,),);
    expect(stale.textSelection, isNull);
    editor.dispose();
  });

  test('finds a moved nested block by ID rather than its old path', () {
    final first = block('target');
    final before = Document(root: Node(type: 'page', children: [first]));
    expect(findDiscussionBlock(before, 'target')?.path, [0]);

    final moved = block('target');
    final after = Document(root: Node(type: 'page', children: [
      block('other'),
      block('parent', children: [moved]),
    ],),);
    expect(findDiscussionBlock(after, 'target'), same(moved));
    expect(findDiscussionBlock(after, 'target')?.path, [1, 0]);
    expect(findDiscussionBlock(after, 'missing'), isNull);
    expect(findDiscussionBlock(after, after.root.id), isNull);
  });

  test('duplicate stable IDs are ambiguous and cannot be navigated', () {
    final doc = Document(root: Node(type: 'page', children: [
      block('same'),
      block('parent', children: [block('same')]),
    ],),);
    expect(findDiscussionBlock(doc, 'same'), isNull);
  });

  test('collapsed ancestor is detected without modifying document state', () {
    final target = block('target');
    final toggle = Node(
      type: app_toggle.ToggleListBlockKeys.type,
      attributes: {app_toggle.ToggleListBlockKeys.collapsed: true},
      children: [target],
    );
    final doc = Document(root: Node(type: 'page', children: [toggle]));
    final before = doc.toJson();
    expect(discussionBlockIsHidden(doc, target), isTrue);
    expect(discussionBlockIsHidden(doc, toggle), isFalse);
    expect(doc.toJson(), before);
  });
}
