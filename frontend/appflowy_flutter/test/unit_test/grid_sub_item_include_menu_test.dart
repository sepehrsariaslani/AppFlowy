import 'package:appflowy/plugins/database/application/row/sub_item_tree.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_sub_item_include_menu.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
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
