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

  test('secondary group folds only within the same primary group and field', () {
    final tree = SubItemTree.empty().move('child', 'parent');
    final folds = GroupedListCollapse();
    const a = (fieldId: 'teams', sectionId: 'a');
    const b = (fieldId: 'teams', sectionId: 'b');
    const anotherField = (fieldId: 'version', sectionId: 'a');
    const rows = ['parent', 'child'];
    List<(String, int)> project(String primary, ListSubgroupScope subgroup, List<String> page) =>
        folds.project(tree, primary, page, subgroup: subgroup)
            .map((row) => (row.id, row.depth))
            .toList();

    folds.toggle('open', 'parent', subgroup: a);
    expect(project('open', a, rows), [('parent', 0)]);
    expect(project('open', b, rows), [('parent', 0), ('child', 1)]);
    expect(project('closed', a, rows), [('parent', 0), ('child', 1)]);
    expect(project('open', anotherField, rows), [('parent', 0), ('child', 1)]);
    expect(project('open', a, ['child']), [('child', 0)]);
    expect(folds.project(tree, 'open', rows).length, 2);
    folds.remove('open');
    expect(project('open', a, rows), [('parent', 0), ('child', 1)]);
  });

  test('bulk grouping preserves other subgroups and branches outside the loaded page', () {
    final tree = SubItemTree.empty()
        .move('child', 'parent')
        .move('outside-child', 'outside');
    final folds = GroupedListCollapse();
    const a = (fieldId: 'teams', sectionId: 'a');
    const b = (fieldId: 'teams', sectionId: 'b');
    final branches = tree.visibleBranches(['parent', 'child']);
    folds.toggle('open', 'outside', subgroup: a);
    folds.setBranches('open', branches, collapse: true, subgroup: a);
    expect(folds.isCollapsed('open', 'parent', subgroup: a), isTrue);
    expect(folds.isCollapsed('open', 'parent', subgroup: b), isFalse);
    expect(folds.isCollapsed('done', 'parent', subgroup: a), isFalse);
    folds.setBranches('open', branches, collapse: false, subgroup: a);
    expect(folds.isCollapsed('open', 'parent', subgroup: a), isFalse);
    expect(folds.isCollapsed('open', 'outside', subgroup: a), isTrue);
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

  testWidgets('bulk List controls only change branches from this loaded page', (tester) async {
    final tree = SubItemTree.empty()
        .move('child', 'parent')
        .move('grandchild', 'child')
        .move('outside-child', 'outside');
    const page = ['parent', 'child', 'grandchild'];
    final branches = tree.visibleBranches(page);
    final collapsed = {'outside'};

    expect(branches, {'parent', 'child'});
    await tester.pumpWidget(
      MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(
            body: StatefulBuilder(
              builder: (context, setState) => ListHierarchyBranchButtons(
                expandLabel: 'بازکردن همه',
                collapseLabel: 'جمع‌کردن همه',
                onExpand: branches.any(collapsed.contains)
                    ? () => setState(() => collapsed.removeAll(branches))
                    : null,
                onCollapse: branches.any((id) => !collapsed.contains(id))
                    ? () => setState(() => collapsed.addAll(branches))
                    : null,
              ),
            ),
          ),
        ),
      ),
    );
    expect(tester.widget<TextButton>(find.widgetWithText(TextButton, 'بازکردن همه')).onPressed, isNull);
    await tester.tap(find.text('جمع‌کردن همه'));
    await tester.pump();
    expect(tree.project(page, collapsed).map((row) => row.id), ['parent']);
    await tester.tap(find.text('بازکردن همه'));
    await tester.pump();
    expect(tree.project(page, collapsed).map((row) => row.id), page);
    expect(collapsed, {'outside'});
    expect(tree.parents['outside-child'], 'outside');
  });
}
