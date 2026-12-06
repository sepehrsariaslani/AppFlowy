import 'package:appflowy/plugins/database/widgets/row/related_subtable_preview.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  Widget fixture(List<String> names, {
    bool loading = false, bool failed = false, bool incomplete = false, VoidCallback? onRetry,
  }) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(
            body: SingleChildScrollView(
              child: RelatedSubtablePreview(
                names: names, title: 'عنوان‌های زیرجدول', empty: 'عنوانی در دسترس نیست',
                untitled: 'بدون عنوان', more: 'نمایش بیشتر',
                search: 'جست‌وجوی عنوان‌های مرتبط', noMatches: 'عنوانی با این جست‌وجو پیدا نشد',
                clearSearch: 'پاک‌کردن جست‌وجوی زیرجدول',
                describeCount: (shown, loaded) => '$shown از $loaded ردیف بارگیری‌شده',
                sortOriginal: 'عنوان: ترتیب اصلی',
                sortAscending: 'عنوان: صعودی',
                sortDescending: 'عنوان: نزولی',
                loading: loading, failed: failed, incomplete: incomplete, onRetry: onRetry,
                loadingLabel: 'در حال بارگیری ردیف‌ها',
                failureLabel: 'بارگیری ردیف‌ها انجام نشد',
                incompleteLabel: 'بعضی ردیف‌های مرتبط در دسترس نیستند',
                retryLabel: 'تلاش دوباره',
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
    expect(find.text('20 از 21 ردیف بارگیری‌شده'), findsOneWidget);
    await tester.ensureVisible(find.text('نمایش بیشتر'));
    await tester.tap(find.text('نمایش بیشتر'));
    await tester.pump();
    expect(find.text('هزینهٔ 20'), findsOneWidget);
    expect(find.text('21 از 21 ردیف بارگیری‌شده'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('normalizes Persian and Arabic keyboard variants without altering the title', (tester) async {
    await tester.pumpWidget(fixture(const ['چاپ کارت ۱۲', 'طراحی پوستر', '']));
    await tester.enterText(find.byType(TextField), 'كارت 12');
    await tester.pump();
    expect(find.text('چاپ کارت ۱۲'), findsOneWidget);
    expect(find.text('طراحی پوستر'), findsNothing);
    expect(find.text('بدون عنوان'), findsNothing);
    await tester.enterText(find.byType(TextField), 'وجود ندارد');
    await tester.pump();
    expect(find.text('عنوانی با این جست‌وجو پیدا نشد'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '');
    await tester.pump();
    expect(find.text('طراحی پوستر'), findsOneWidget);
    expect(find.text('چاپ کارت ۱۲'), findsOneWidget);
  });

  testWidgets('cycles title order locally with Persian digits, stable ties and blanks last', (tester) async {
    final original = ['هزینه ۱۰', '', 'هزینه ۲', 'هزینه ٠٢', 'پوستر'];
    await tester.pumpWidget(fixture(original));
    double top(String title) => tester.getTopLeft(find.text(title)).dy;
    expect(top('هزینه ۱۰'), lessThan(top('بدون عنوان')));
    await tester.tap(find.text('عنوان: ترتیب اصلی'));
    await tester.pump();
    expect(top('هزینه ۲'), lessThan(top('هزینه ٠٢')));
    expect(top('هزینه ٠٢'), lessThan(top('هزینه ۱۰')));
    expect(top('هزینه ۱۰'), lessThan(top('بدون عنوان')));
    await tester.tap(find.text('عنوان: صعودی'));
    await tester.pump();
    expect(top('هزینه ۱۰'), lessThan(top('هزینه ۲')));
    expect(top('هزینه ۲'), lessThan(top('هزینه ٠٢')));
    expect(top('پوستر'), lessThan(top('بدون عنوان')));
    await tester.enterText(find.byType(TextField), 'هزینه');
    await tester.pump();
    expect(find.text('پوستر'), findsNothing);
    expect(top('هزینه ۱۰'), lessThan(top('هزینه ۲')));
    await tester.tap(find.text('عنوان: نزولی'));
    await tester.pump();
    expect(top('هزینه ۱۰'), lessThan(top('هزینه ٠٢')));
    expect(original, ['هزینه ۱۰', '', 'هزینه ۲', 'هزینه ٠٢', 'پوستر']);
  });

  testWidgets('shows failure, explicit retry, then loading and recovery without showing stale titles', (tester) async {
    var retries = 0;
    await tester.pumpWidget(fixture(const ['عنوان قبلی'], failed: true, onRetry: () => retries++));
    expect(find.text('بارگیری ردیف‌ها انجام نشد'), findsOneWidget);
    expect(find.text('عنوان قبلی'), findsNothing);
    expect(find.text('عنوانی در دسترس نیست'), findsNothing);
    await tester.tap(find.text('تلاش دوباره'));
    expect(retries, 1);

    await tester.pumpWidget(fixture(const ['عنوان قبلی'], loading: true, onRetry: () => retries++));
    expect(find.text('در حال بارگیری ردیف‌ها'), findsOneWidget);
    expect(find.text('تلاش دوباره'), findsNothing);
    expect(find.text('عنوان قبلی'), findsNothing);

    await tester.pumpWidget(fixture(const ['ردیف مرتبط']));
    expect(find.text('ردیف مرتبط'), findsOneWidget);
    expect(find.text('بارگیری ردیف‌ها انجام نشد'), findsNothing);
  });

  testWidgets('reports filtered rows and clears search while keeping sort and the incomplete notice', (tester) async {
    final names = ['هزینه ۱۰', 'پوستر', 'هزینه ۲'];
    await tester.pumpWidget(fixture(names, incomplete: true));
    await tester.tap(find.text('عنوان: ترتیب اصلی'));
    await tester.pump();
    await tester.enterText(find.byType(TextField), 'هزینه');
    await tester.pump();
    expect(find.text('2 از 3 ردیف بارگیری‌شده'), findsOneWidget);
    expect(find.text('پوستر'), findsNothing);
    await tester.enterText(find.byType(TextField), 'بی‌نتیجه');
    await tester.pump();
    expect(find.text('0 از 3 ردیف بارگیری‌شده'), findsOneWidget);
    await tester.tap(find.text('پاک‌کردن جست‌وجوی زیرجدول'));
    await tester.pump();
    expect(find.text('3 از 3 ردیف بارگیری‌شده'), findsOneWidget);
    expect(find.text('عنوان: صعودی'), findsOneWidget);
    expect(find.text('بعضی ردیف‌های مرتبط در دسترس نیستند'), findsOneWidget);
    expect(tester.widget<TextField>(find.byType(TextField)).controller?.text, isEmpty);
    expect(names, ['هزینه ۱۰', 'پوستر', 'هزینه ۲']);
  });

  testWidgets('keeps readable linked titles while warning about an incomplete read', (tester) async {
    var retries = 0;
    await tester.pumpWidget(fixture(const ['ردیف قابل خواندن'], incomplete: true, onRetry: () => retries++));
    expect(find.text('ردیف قابل خواندن'), findsOneWidget);
    expect(find.text('بعضی ردیف‌های مرتبط در دسترس نیستند'), findsOneWidget);
    expect(find.text('بارگیری ردیف‌ها انجام نشد'), findsNothing);
    await tester.tap(find.text('تلاش دوباره'));
    expect(retries, 1);

    await tester.pumpWidget(fixture(const [], incomplete: true, onRetry: () => retries++));
    expect(find.text('عنوانی در دسترس نیست'), findsNothing);
    expect(find.text('بعضی ردیف‌های مرتبط در دسترس نیستند'), findsOneWidget);
    await tester.pumpWidget(fixture(const ['ردیف قابل خواندن', 'ردیف بازیابی‌شده']));
    expect(find.text('ردیف بازیابی‌شده'), findsOneWidget);
    expect(find.text('بعضی ردیف‌های مرتبط در دسترس نیستند'), findsNothing);
  });

  testWidgets('does not display a count or guess when no linked names are readable', (tester) async {
    await tester.pumpWidget(fixture(const []));
    expect(find.text('عنوانی در دسترس نیست'), findsOneWidget);
    expect(find.textContaining('ردیف بارگیری‌شده'), findsNothing);
    expect(find.byType(TextButton), findsNothing);
  });
}
