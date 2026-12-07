import 'package:appflowy/plugins/document/presentation/editor_plugins/outline/outline_headings.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/toggle/toggle_block_component.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('collects nested headings in document order and respects depth', () {
    final first = headingNode(level: 1, text: 'First');
    final nested = toggleHeadingNode(level: 2, text: 'Nested');
    final deep = headingNode(level: 3, text: 'Deep');
    final document = Document(
        root: pageNode(children: [
      first,
      paragraphNode(text: 'Parent', children: [nested, deep]),
      toggleListBlockNode(text: 'Not a heading'),
      headingNode(level: 1),
    ],),);
    addTearDown(document.dispose);

    final result = collectOutlineHeadings(document, 2);
    expect(result.hasHeadings, isTrue);
    expect(result.visible, [first, nested]);
    expect(collectOutlineHeadings(document, 0).hasHeadings, isTrue);
    expect(collectOutlineHeadings(document, 0).visible, isEmpty);
  });

  test('ignores non-headings in a large document', () {
    final heading = headingNode(level: 1, text: 'Last');
    final document = Document(
        root: pageNode(children: [
      ...List.generate(5000, (index) => paragraphNode(text: '$index')),
      heading,
    ],),);
    addTearDown(document.dispose);
    final blank = Document.blank();
    addTearDown(blank.dispose);

    expect(collectOutlineHeadings(document, 6).visible, [heading]);
    expect(collectOutlineHeadings(blank, 6).hasHeadings, isFalse);
  });
}
