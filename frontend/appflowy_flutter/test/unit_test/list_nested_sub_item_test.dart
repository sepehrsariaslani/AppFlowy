import 'package:appflowy/plugins/database/application/row/sub_item_tree.dart';
import 'package:appflowy/plugins/database/grid/presentation/list_nested_sub_item.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('nested list projects the loaded rows without inventing a hidden parent', () {
    final tree = SubItemTree.empty()
        .move('child', 'parent')
        .move('grandchild', 'child')
        .move('orphan', 'hidden');

    final expanded = tree.project(['grandchild', 'parent', 'orphan', 'child'], {});
    expect(expanded.map((row) => (row.id, row.depth)), [
      ('parent', 0), ('child', 1), ('grandchild', 2), ('orphan', 0),
    ]);
    final collapsed = tree.project(['grandchild', 'parent', 'orphan', 'child'], {'parent'});
    expect(collapsed.map((row) => row.id), ['parent', 'orphan']);
    expect(tree.parents['grandchild'], 'child');
  });

  test('grouped hierarchy folds independently using only visible group pages', () {
    final tree = SubItemTree.empty()
        .move('child', 'parent')
        .move('unloaded', 'parent')
        .move('other-child', 'outside-parent');
    final folds = GroupedListCollapse();
    List<(String, int)> rows(String groupId, List<String> visible) => folds
        .project(tree, groupId, visible)
        .map((row) => (row.id, row.depth))
        .toList();

    expect(rows('a', ['parent', 'child']), [('parent', 0), ('child', 1)]);
    folds.toggle('a', 'parent');
    expect(folds.isCollapsed('a', 'parent'), isTrue);
    expect(rows('a', ['parent', 'child', 'unloaded']), [('parent', 0)]);
    expect(rows('b', ['parent', 'child']), [('parent', 0), ('child', 1)]);
    expect(rows('c', ['other-child']), [('other-child', 0)]);

    folds.remove('a');
    expect(rows('a', ['parent', 'child', 'unloaded']), [
      ('parent', 0), ('child', 1), ('unloaded', 1),
    ]);
    expect(tree.parents['other-child'], 'outside-parent');
  });

  testWidgets('RTL disclosure has a separate tap and caps indentation', (tester) async {
    var folded = 0;
    var opened = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(
            body: ListNestedSubItem(
              depth: 30,
              expanded: true,
              expandLabel: 'بازکردن',
              collapseLabel: 'جمع‌کردن',
              onToggle: () => folded++,
              child: TextButton(
                onPressed: () => opened++,
                child: const Text('تسک'),
              ),
            ),
          ),
        ),
      ),
    );

    final button = find.byTooltip('جمع‌کردن');
    await tester.tap(button);
    expect(folded, 1);
    expect(opened, 0);
    await tester.tap(find.text('تسک'));
    expect(opened, 1);
    expect(tester.getTopRight(button).dx, lessThanOrEqualTo(740));
  });
}
