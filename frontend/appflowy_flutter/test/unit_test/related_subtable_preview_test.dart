import 'package:appflowy/plugins/database/widgets/row/related_subtable_preview.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  Widget fixture(List<String> names) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(
            body: SingleChildScrollView(
              child: RelatedSubtablePreview(
                names: names, title: 'عنوان‌های زیرجدول', empty: 'عنوانی در دسترس نیست',
                untitled: 'بدون عنوان', more: 'نمایش بیشتر',
              ),
            ),
          ),
        ),
      );

  testWidgets('shows a bounded RTL list and reveals remaining linked titles', (tester) async {
    await tester.pumpWidget(fixture(List.generate(21, (index) => index == 0 ? '' : 'هزینهٔ $index')));
    expect(find.text('عنوان‌های زیرجدول'), findsOneWidget);
    expect(find.text('بدون عنوان'), findsOneWidget);
    expect(find.text('هزینهٔ 20'), findsNothing);
    await tester.ensureVisible(find.text('نمایش بیشتر'));
    await tester.tap(find.text('نمایش بیشتر'));
    await tester.pump();
    expect(find.text('هزینهٔ 20'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('does not display a count or guess when no linked names are readable', (tester) async {
    await tester.pumpWidget(fixture(const []));
    expect(find.text('عنوانی در دسترس نیست'), findsOneWidget);
    expect(find.byType(TextButton), findsNothing);
  });
}
