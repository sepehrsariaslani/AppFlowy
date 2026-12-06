import 'package:appflowy/plugins/database/application/row/task_dependency_graph.dart';
import 'package:appflowy/plugins/database/grid/presentation/timeline_dependency_list.dart';
import 'package:flutter/material.dart';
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

    final longQuery = List.filled(130, 'ا').join();
    await tester.enterText(find.byType(TextField), longQuery);
    await tester.pump();
    expect(tester.widget<EditableText>(find.byType(EditableText))
        .controller.text.length, 120);
  });
}
