import 'package:appflowy/plugins/database/application/row/task_dependency_graph.dart';
import 'package:appflowy/plugins/database/grid/presentation/timeline_dependency_list.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

TaskScheduleDates dates(int start, int end) => (
      start: DateTime(2026, 12, start),
      end: DateTime(2026, 12, end),
      startTimed: false,
      endTimed: false,
    );

void main() {
  test('only projected endpoints appear, with conflict and bound', () {
    final graph = TaskDependencyGraph.empty()
        .change('task', 'earlier', add: true)
        .change('task', 'overlap', add: true)
        .change('task', 'filtered', add: true)
        .change('filtered', 'earlier', add: true);
    final projection = {
      'earlier': dates(1, 2),
      'overlap': dates(2, 4),
      'task': dates(4, 7),
    };

    final projected = timelineDependencies(graph, projection);
    expect(projected.limited, isFalse);
    expect(projected.pairs, [
      (before: 'earlier', after: 'task', conflict: false),
      (before: 'overlap', after: 'task', conflict: true),
    ]);
    final limited = timelineDependencies(graph, projection, limit: 1);
    expect(limited.pairs, projected.pairs.take(1).toList());
    expect(limited.limited, isTrue);
    expect(timelineDependencies(graph.setEnabled(false), projection).pairs, isEmpty);
  });

  test('sorts visible dependency names naturally and keeps ties stable', () {
    const source = <TimelineDependency>[
      (before: 'ten', after: 'a', conflict: false),
      (before: 'two', after: 'c', conflict: true),
      (before: 'two-ar', after: 'b', conflict: false),
      (before: 'blank', after: 'g', conflict: true),
    ];
    const titles = {
      'ten': 'کار ۱۰', 'two': 'کار ۲', 'two-ar': 'كار ٠٢',
      'a': 'کار ۲۰', 'b': 'کار ۵', 'c': 'کار ۱۱', 'g': 'کار ۲',
    };
    expect(
      orderTimelineDependencies(source, titles, TimelineDependencyOrder.predecessor)
          .map((edge) => edge.before),
      ['two', 'two-ar', 'ten', 'blank'],
    );
    expect(
      orderTimelineDependencies(source, titles, TimelineDependencyOrder.successor)
          .map((edge) => edge.after),
      ['g', 'b', 'c', 'a'],
    );
    expect(source.map((edge) => edge.before), ['ten', 'two', 'two-ar', 'blank']);
  });

  testWidgets('copies only current filtered dependency lines after access check', (tester) async {
    final copied = <String>[];
    var allowed = false;
    final messenger = tester.binding.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') {
        copied.add((call.arguments as Map)['text'] as String);
      }
      return null;
    });
    addTearDown(() => messenger.setMockMethodCallHandler(SystemChannels.platform, null));

    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: TimelineDependencyList(
          pairs: const [
            (before: 'row-1', after: 'row-2', conflict: true),
            (before: 'row-3', after: 'row-4', conflict: false),
          ],
          titles: const {'row-1': 'طرح', 'row-2': 'بازبینی', 'row-3': 'تحویل', 'row-4': 'انتشار'},
          onOpen: (_) {},
          canCopy: () async => allowed,
          copyLabels: (action: 'کپی', heading: 'وابستگی‌ها', copied: 'کپی شد', failed: 'ناموفق'),
          searchLabel: 'جست‌وجو',
          emptyLabel: 'نتیجه‌ای نیست',
          untitledLabel: 'بی‌عنوان',
          conflictLabel: 'تداخل',
          onlyConflictsLabel: (count) => 'فقط تداخل‌ها ($count)',
          noVisibleConflictsLabel: 'تداخلی نیست',
          noMatchingConflictsLabel: 'نتیجه‌ای نیست',
          beforeLabel: (name) => 'پیش‌نیاز: $name',
          afterLabel: (name) => 'بعدی: $name',
          moreLabel: 'بیشتر',
        ),
      ),
    ),);
    await tester.enterText(find.byType(TextField), 'بازبيني');
    await tester.pump();
    expect(copied, isEmpty);
    await tester.tap(find.text('کپی'));
    await tester.pumpAndSettle();
    expect(copied, isEmpty);
    expect(find.text('ناموفق'), findsOneWidget);

    allowed = true;
    await tester.tap(find.text('کپی'));
    await tester.pumpAndSettle();
    expect(copied, ['وابستگی‌ها\nپیش‌نیاز: طرح · بعدی: بازبینی · تداخل']);
    expect(find.text('کپی شد'), findsOneWidget);
  });

  testWidgets('RTL search spans both ends with Persian digits and half-space', (tester) async {
    String? opened;
    await tester.pumpWidget(
      MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          body: TimelineDependencyList(
            pairs: const [
              (before: 'one', after: 'two', conflict: true),
              (before: 'three', after: 'four', conflict: false),
              (before: 'blank', after: 'five', conflict: false),
            ],
            titles: const {
              'one': 'پیش‌نویس ۱۲',
              'two': 'بازبینی',
              'three': 'تحویل',
              'four': 'انتشار',
              'blank': '   ',
              'five': 'کنترل نهایی',
            },
            onOpen: (id) => opened = id,
            linkTypeLabel: 'پایان به شروع',
            schedule: {
              'one': (
                start: DateTime(2026, 12, 1, 9),
                end: DateTime(2026, 12, 2, 13),
                startTimed: true,
                endTimed: true,
              ),
              'two': (
                start: DateTime(2026, 12, 2, 10),
                end: DateTime(2026, 12, 3, 11),
                startTimed: true,
                endTimed: true,
              ),
              'three': dates(1, 2),
              'four': dates(3, 4),
            },
            formatConflict: (before, after, timed) =>
                'پایان ${before.hour}؛ شروع ${after.hour}؛ ساعت: $timed',
            searchLabel: 'جست‌وجو',
            clearFiltersLabel: 'پاک کردن فیلترها',
            emptyLabel: 'نتیجه‌ای نیست',
            untitledLabel: 'بی‌عنوان',
            conflictLabel: 'هم‌پوشانی',
            onlyConflictsLabel: (count) => 'فقط تداخل‌ها ($count)',
            noVisibleConflictsLabel: 'تداخلی در این فهرست دیده نشد',
            noMatchingConflictsLabel: 'تداخل مطابق جست‌وجو پیدا نشد',
            beforeLabel: (name) => 'پیش‌نیاز: $name',
            afterLabel: (name) => 'کار بعدی: $name',
            moreLabel: 'بیشتر',
          ),
        ),
      ),
      ),
    );

    expect(Directionality.of(tester.element(find.byType(TextField))), TextDirection.rtl);
    expect(find.text('پایان به شروع'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'بازبيني پيش نويس 12');
    await tester.pump();
    expect(find.text('هم‌پوشانی'), findsOneWidget);
    expect(find.text('پیش‌نیاز: تحویل'), findsNothing);
    expect(find.text('پایان 13؛ شروع 10؛ ساعت: true'), findsOneWidget);
    await tester.tap(find.text('کار بعدی: بازبینی'));
    expect(opened, 'two');

    await tester.enterText(find.byType(TextField), 'انتشار');
    await tester.pump();
    expect(find.text('پیش‌نیاز: تحویل'), findsOneWidget);
    expect(find.text('هم‌پوشانی'), findsNothing);
    expect(find.text('پایان 13؛ شروع 10؛ ساعت: true'), findsNothing);

    await tester.enterText(find.byType(TextField), 'کنترل بی عنوان');
    await tester.pump();
    expect(find.text('پیش‌نیاز: بی‌عنوان'), findsOneWidget);
    expect(find.text('کار بعدی: کنترل نهایی'), findsOneWidget);

    // Terms are not collected across different dependency pairs.
    await tester.enterText(find.byType(TextField), 'تحویل بازبینی');
    await tester.pump();
    expect(find.text('نتیجه‌ای نیست'), findsOneWidget);

    await tester.enterText(find.byType(TextField), '');
    await tester.pump();
    await tester.tap(find.text('فقط تداخل‌ها (1)'));
    await tester.pump();
    expect(find.text('هم‌پوشانی'), findsOneWidget);
    expect(find.text('کار بعدی: انتشار'), findsNothing);

    await tester.enterText(find.byType(TextField), 'انتشار');
    await tester.pump();
    expect(find.text('تداخل مطابق جست‌وجو پیدا نشد'), findsOneWidget);
    await tester.tap(find.text('فقط تداخل‌ها (1)'));
    await tester.pump();
    expect(find.text('کار بعدی: انتشار'), findsOneWidget);

    await tester.tap(find.text('فقط تداخل‌ها (1)'));
    await tester.pump();
    expect(find.text('تداخل مطابق جست‌وجو پیدا نشد'), findsOneWidget);
    await tester.tap(find.text('پاک کردن فیلترها'));
    await tester.pump();
    final field = tester.widget<TextField>(find.byType(TextField));
    expect(field.controller!.text, isEmpty);
    expect(field.focusNode!.hasFocus, isTrue);
    expect(find.text('کار بعدی: انتشار'), findsOneWidget);
    expect(find.text('هم‌پوشانی'), findsOneWidget);
    expect(find.text('پاک کردن فیلترها'), findsNothing);
    expect(opened, 'two');

    final longQuery = List.filled(130, 'ا').join();
    await tester.enterText(find.byType(TextField), longQuery);
    await tester.pump();
    expect(tester.widget<EditableText>(find.byType(EditableText))
        .controller.text.length, 120,);
  });
}
