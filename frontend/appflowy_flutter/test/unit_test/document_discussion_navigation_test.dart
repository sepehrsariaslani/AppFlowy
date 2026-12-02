import 'package:appflowy/plugins/document/presentation/document_discussion_navigation.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter_test/flutter_test.dart';

Node block(String id, {List<Node> children = const []}) =>
    Node(id: id, type: 'paragraph', children: children);

void main() {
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
      type: ToggleListBlockKeys.type,
      attributes: {ToggleListBlockKeys.collapsed: true},
      children: [target],
    );
    final doc = Document(root: Node(type: 'page', children: [toggle]));
    final before = doc.toJson();
    expect(discussionBlockIsHidden(doc, target), isTrue);
    expect(discussionBlockIsHidden(doc, toggle), isFalse);
    expect(doc.toJson(), before);
  });
}
