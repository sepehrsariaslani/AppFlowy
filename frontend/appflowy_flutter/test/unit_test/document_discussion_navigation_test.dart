import 'package:appflowy/plugins/document/presentation/document_discussion_navigation.dart';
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
    ));
    final box = tester.renderObject<RenderBox>(find.byKey(block));
    final host = tester.renderObject<RenderBox>(find.byKey(viewport));
    final other = tester.renderObject<RenderBox>(find.byKey(unrelated));
    expect(discussionHighlightRect(box, host), const Rect.fromLTWH(20, 10, 80, 30));
    expect(discussionHighlightRect(other, host), isNull);
    expect(discussionHighlightRect(host, host), isNull);
    await tester.pumpWidget(const SizedBox());
    expect(discussionHighlightRect(box, host), isNull);
  });

  test('finds a moved nested block by ID rather than its old path', () {
    final first = block('target');
    final before = Document(root: Node(type: 'page', children: [first]));
    expect(findDiscussionBlock(before, 'target')?.path, [0]);

    final moved = block('target');
    final after = Document(root: Node(type: 'page', children: [
      block('other'),
      block('parent', children: [moved]),
    ]));
    expect(findDiscussionBlock(after, 'target'), same(moved));
    expect(findDiscussionBlock(after, 'target')?.path, [1, 0]);
    expect(findDiscussionBlock(after, 'missing'), isNull);
    expect(findDiscussionBlock(after, after.root.id), isNull);
  });

  test('duplicate stable IDs are ambiguous and cannot be navigated', () {
    final doc = Document(root: Node(type: 'page', children: [
      block('same'),
      block('parent', children: [block('same')]),
    ]));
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
