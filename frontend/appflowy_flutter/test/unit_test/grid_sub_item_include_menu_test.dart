import 'package:appflowy/plugins/database/application/row/sub_item_tree.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_sub_item_include_menu.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('bulk fold controls affect only branches with a visible child', (tester) async {
    final tree = SubItemTree.read({
      SubItemTree.metadataKey: {
        'version': 1,
        'parents': {'child': 'parent', 'hidden-child': 'hidden', 'orphan': 'absent'},
      },
    });
    const visible = ['parent', 'child', 'hidden', 'orphan'];
    final folded = {'hidden'};
    final branches = tree.visibleBranches(visible);

    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: StatefulBuilder(
          builder: (context, setState) => GridSubItemBranchButtons(
            expandLabel: 'باز کردن',
            collapseLabel: 'بستن',
            canExpand: branches.any(folded.contains),
            canCollapse: branches.any((id) => !folded.contains(id)),
            onChanged: (collapse) => setState(() {
              if (collapse) {
                folded.addAll(branches);
              } else {
                folded.removeAll(branches);
              }
            }),
          ),
        ),
      ),
    ),);
    expect(branches, {'parent'});
    await tester.tap(find.text('بستن'));
    await tester.pump();
    expect(tree.project(visible, folded).map((row) => row.id), ['parent', 'hidden', 'orphan']);
    await tester.tap(find.text('باز کردن'));
    await tester.pump();
    expect(folded, {'hidden'});
    expect(tree.project(visible, folded).map((row) => row.id), visible);
    expect(tree.parents['orphan'], 'absent');
  });

  testWidgets('the RTL sub-item menu emits the explicitly selected mode',
      (tester) async {
    SubItemInclude? chosen;

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Directionality(
            textDirection: TextDirection.rtl,
            child: GridSubItemIncludeMenu(
              label: 'نوع ردیف‌ها',
              labels: const {
                SubItemInclude.all: 'والدها و زیرتسک‌ها',
                SubItemInclude.parents: 'فقط ردیف‌های والد',
                SubItemInclude.children: 'فقط زیرتسک‌ها',
              },
              value: SubItemInclude.all,
              onChanged: (value) => chosen = value,
            ),
          ),
        ),
      ),
    );
    expect(find.text('نوع ردیف‌ها'), findsOneWidget);
    expect(chosen, isNull);
    await tester.tap(find.byType(DropdownButton<SubItemInclude>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('فقط زیرتسک‌ها').last);
    await tester.pumpAndSettle();
    expect(chosen, SubItemInclude.children);
  });
}
