import 'package:appflowy/plugins/database/application/row/sprint_plan.dart';
import 'package:appflowy/plugins/database/grid/presentation/sprint_visible_review.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final plan = SprintPlan.empty()
      .create(const Sprint(
        id: 'sprint',
        name: 'اسپرینت یک',
        start: '2026-12-06',
        end: '2026-12-13',
      ))
      .start('sprint')
      .assign('in-sprint', 'sprint')
      .assign('outside', 'sprint');
  final initialPlan = plan.fingerprint;

  Future<void> show(WidgetTester tester, Set<String> ids, {String query = '', ValueChanged<String>? onOpen}) =>
      tester.pumpWidget(
        MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: SprintVisibleReview(
                plan: plan,
                visibleIds: ids,
                titles: const {
                  'in-sprint': 'آماده‌سازی ۱۲',
                  'backlog-row': 'ارسال',
                  'outside': 'نباید دیده شود',
                },
                query: query,
                backlogLabel: 'بک‌لاگ',
                untitledLabel: 'بدون عنوان',
                emptyLabel: 'نمای جاری تسکی ندارد',
                noMatchLabel: 'تسکی مطابق جست‌وجو نیست',
                onOpen: onOpen,
              ),
            ),
          ),
        ),
      );

  testWidgets('shows only current rows, with sprint and backlog labels', (tester) async {
    await show(tester, {'in-sprint', 'backlog-row', 'unloaded'});
    expect(find.text('آماده‌سازی ۱۲'), findsOneWidget);
    expect(find.text('اسپرینت یک'), findsOneWidget);
    expect(find.text('ارسال'), findsOneWidget);
    expect(find.text('بک‌لاگ'), findsNWidgets(2));
    expect(find.text('بدون عنوان'), findsOneWidget);
    expect(find.text('نباید دیده شود'), findsNothing);
    expect(find.byType(Checkbox), findsNothing);
    expect(plan.fingerprint, initialPlan);

    await show(tester, {'backlog-row'});
    expect(find.text('آماده‌سازی ۱۲'), findsNothing);
    expect(find.text('ارسال'), findsOneWidget);
  });

  testWidgets('opens the exact visible row and uses no mutation callback', (tester) async {
    final opened = <String>[];
    await show(tester, {'in-sprint', 'backlog-row'}, onOpen: opened.add);

    await tester.tap(find.text('ارسال'));
    expect(opened, ['backlog-row']);
    expect(find.text('نباید دیده شود'), findsNothing);

    await show(tester, {'in-sprint'});
    await tester.tap(find.text('آماده‌سازی ۱۲'), warnIfMissed: false);
    expect(opened, ['backlog-row']);
    expect(plan.fingerprint, initialPlan);
  });

  testWidgets('matches Persian title variants and distinguishes empty states', (tester) async {
    await show(tester, {'in-sprint', 'backlog-row'}, query: 'آماده سازي 12');
    expect(find.text('آماده‌سازی ۱۲'), findsOneWidget);
    expect(find.text('ارسال'), findsNothing);

    await show(tester, {'in-sprint'}, query: 'نباید دیده شود');
    expect(find.text('تسکی مطابق جست‌وجو نیست'), findsOneWidget);
    await show(tester, {}, query: 'نباید دیده شود');
    expect(find.text('نمای جاری تسکی ندارد'), findsOneWidget);
  });
}
