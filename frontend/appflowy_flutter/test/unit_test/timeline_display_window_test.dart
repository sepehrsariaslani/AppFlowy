import 'package:appflowy/plugins/database/grid/presentation/timeline_display_window.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('the budget follows loaded render order and counts duplicate IDs only once', () {
    final ids = [
      '', 'a', 'b', 'a', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'b',
    ];
    final subset = TimelineDisplayWindow(ids, TimelineDisplayLimit.ten);

    expect(subset.truncated, isTrue);
    expect(subset.shown, 10);
    expect(subset.total, 11);
    expect(subset.allowed.toList(), ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']);
    expect(TimelineDisplayWindow(ids, TimelineDisplayLimit.twentyFive).truncated, isFalse);
    expect(TimelineDisplayWindow(ids, TimelineDisplayLimit.all).shown, 11);
  });

  testWidgets('the actual RTL menu has the five options and honors disabled state', (tester) async {
    TimelineDisplayLimit? chosen;
    const label = 'تعداد کارهای قابل‌نمایش';
    const labels = {
      TimelineDisplayLimit.all: 'همهٔ کارها',
      TimelineDisplayLimit.ten: '۱۰',
      TimelineDisplayLimit.twentyFive: '۲۵',
      TimelineDisplayLimit.fifty: '۵۰',
      TimelineDisplayLimit.oneHundred: '۱۰۰',
    };

    Widget testApp(ValueChanged<TimelineDisplayLimit>? onChanged) => MaterialApp(
      home: Scaffold(
        body: Directionality(
          textDirection: TextDirection.rtl,
          child: TimelineDisplayLimitMenu(
            label: label,
            labels: labels,
            value: TimelineDisplayLimit.all,
            onChanged: onChanged,
          ),
        ),
      ),
    );

    await tester.pumpWidget(testApp(null));
    final menu = find.byType(PopupMenuButton<TimelineDisplayLimit>);
    expect(tester.widget<PopupMenuButton<TimelineDisplayLimit>>(menu).enabled, isFalse);

    await tester.pumpWidget(testApp((value) => chosen = value));
    await tester.tap(menu);
    await tester.pumpAndSettle();
    expect(find.byType(PopupMenuItem<TimelineDisplayLimit>), findsNWidgets(5));
    await tester.tap(find.text('۲۵'));
    await tester.pumpAndSettle();
    expect(chosen, TimelineDisplayLimit.twentyFive);
  });
}
