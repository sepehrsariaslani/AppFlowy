import 'package:appflowy/plugins/database/application/row/sprint_plan.dart';
import 'package:appflowy/plugins/database/grid/presentation/sprint_visible_review.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('resets only sprint search by button or Escape and keeps focus',
      (tester) async {
    var query = '';
    var reviewWasReset = false;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: StatefulBuilder(
            builder: (context, setState) => SprintReviewSearchField(
              query: query,
              label: 'جست‌وجوی اسپرینت',
              clearLabel: 'پاک‌کردن جست‌وجو',
              resetReviewLabel: 'بازنشانی مرور',
              onResetReview: reviewWasReset ? null : () => setState(() {
                query = '';
                reviewWasReset = true;
              }),
              onChanged: (value) => setState(() => query = value),
            ),
          ),
        ),
      ),
    );
    final input = find.byType(TextField);
    final clear = find.byTooltip('پاک‌کردن جست‌وجو');
    expect(clear, findsNothing);
    await tester.enterText(input, 'پکیج ۱۲');
    await tester.pump();
    expect(query, 'پکیج ۱۲');
    await tester.tap(clear);
    await tester.pump();
    expect(query, '');
    expect(tester.widget<TextField>(input).focusNode?.hasFocus, isTrue);
    await tester.enterText(input, 'پکیج ۱۲');
    await tester.pump();
    final controller = tester.widget<TextField>(input).controller!;
    const composing = TextRange(start: 0, end: 4);
    controller.value = controller.value.copyWith(composing: composing);
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pump();
    expect(query, 'پکیج ۱۲');
    expect(controller.text, 'پکیج ۱۲');
    expect(controller.value.composing, composing);

    controller.value = controller.value.copyWith(composing: TextRange.empty);
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pump();
    expect(query, '');
    expect(clear, findsNothing);
    expect(tester.widget<TextField>(input).focusNode?.hasFocus, isTrue);
    expect(reviewWasReset, isFalse);

    await tester.enterText(input, 'پکیج ۱۲');
    await tester.pump();
    await tester.tap(find.byTooltip('بازنشانی مرور'));
    await tester.pump();
    expect(reviewWasReset, isTrue);
    expect(query, '');
    expect(tester.widget<TextField>(input).focusNode?.hasFocus, isTrue);
    expect(find.byTooltip('بازنشانی مرور'), findsNothing);
  });


  final plan = SprintPlan.empty()
      .create(const Sprint(
        id: 'sprint',
        name: 'اسپرینت ۱۲',
        start: '2026-12-06',
        end: '2026-12-13',
      ),)
      .start('sprint')
      .create(const Sprint(
        id: 'hidden',
        name: 'اسپرینت پنهان',
        start: '2026-12-13',
        end: '2026-12-20',
      ),)
      .assign('in-sprint', 'sprint')
      .assign('also-in-sprint', 'sprint')
      .assign('outside', 'hidden');
  final initialPlan = plan.fingerprint;

  Future<void> show(WidgetTester tester, Set<String> ids, {String query = '', bool bySprint = false, bool persian = false, SprintReviewScope scope = SprintReviewScope.all, SprintReviewOrder order = SprintReviewOrder.view, SprintCloseOutcome outcome = SprintCloseOutcome.all, SprintPlan? reviewPlan, ValueChanged<String>? onOpen, bool enableCopy = false}) =>
      tester.pumpWidget(
        MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: SprintVisibleReview(
                plan: reviewPlan ?? plan,
                closedResultLabels: (done: 'انجام‌شده در زمان بستن', unfinished: 'ناتمام در زمان بستن', unknown: 'نتیجه ثبت نشده'),
                formatCloseCounts: (counts) =>
                    'تمام: ${counts.finished}؛ ناتمام: ${counts.unfinished}؛ نامعلوم: ${counts.unknown}',
                visibleIds: ids,
                titles: const {
                  'in-sprint': 'آماده‌سازی ۱۲',
                  'small-title': 'آماده‌سازی ۲',
                  'backlog-row': 'ارسال',
                  'empty-title': '   ',
                  'literal-untitled': 'بدون عنوان',
                  'outside': 'نباید دیده شود',
                },
                query: query,
                scope: scope,
                order: order,
                outcome: outcome,
                outcomeEmptyLabel: 'نتیجه‌ای در این نما نیست',
                scopeEmptyLabel: scope == SprintReviewScope.all ? null : 'این محدوده کار ندارد',
                backlogLabel: 'بک‌لاگ',
                untitledLabel: 'بدون عنوان',
                emptyLabel: 'نمای جاری تسکی ندارد',
                noMatchLabel: 'تسکی مطابق جست‌وجو نیست',
                searchBySprintName: bySprint,
                persianCalendar: persian,
                noSprintMatchLabel: 'اسپرینت هم‌نام در این نما نیست',
                formatSearchCounts: (sprints, tasks) => 'نتیجه: $sprints اسپرینت، $tasks تسک',
                copyLabels: enableCopy ? (
                  action: 'کپی مرور',
                  heading: 'فقط نتایج همین نما',
                  success: 'کپی شد',
                  failure: 'کپی ناموفق بود',
                ) : null,
                planningLabels: (
                  next: 'اسپرینت بعدی',
                  lastClosed: 'آخرین اسپرینت بسته‌شده',
                ),
                formatCopyGroup: enableCopy
                    ? (sprint, count, label) {
                        final name = sprint?.name ?? 'بک‌لاگ';
                        return label == null ? '$name: $count' : '$name · $label: $count';
                      }
                    : null,
                onOpen: onOpen,
              ),
            ),
          ),
        ),
      );

  testWidgets('copies counts only for the filtered review without changing the plan',
      (tester) async {
    final copied = <String>[];
    final messenger = tester.binding.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') {
        copied.add((call.arguments as Map)['text'] as String);
      }
      return null;
    });
    addTearDown(() => messenger.setMockMethodCallHandler(SystemChannels.platform, null));

    await show(
      tester,
      {'in-sprint', 'backlog-row'},
      query: 'آماده‌سازی',
      enableCopy: true,
    );
    expect(copied, isEmpty);
    await tester.tap(find.text('کپی مرور'));
    await tester.pump();
    expect(copied, ['فقط نتایج همین نما\nاسپرینت ۱۲: 1 · 2026-12-06 – 2026-12-13']);
    expect(plan.fingerprint, initialPlan);

    await show(
      tester,
      {'in-sprint', 'backlog-row'},
      query: 'بدون تطابق',
      enableCopy: true,
    );
    expect(find.text('کپی مرور'), findsNothing);
    expect(copied, hasLength(1));

    final closed = SprintPlan.read({
      SprintPlan.metadataKey: {
        'version': 1,
        'sprints': [
          {
            'id': 'closed', 'name': 'اسپرینت بسته', 'phase': 'closed',
            'start': '2026-12-06', 'end': '2026-12-13',
            'closedTotal': 3, 'closedDone': 1,
            'closedCompletion': {'done': true, 'outside': false},
          },
        ],
        'assignments': {'done': 'closed', 'unknown': 'closed', 'outside': 'closed'},
      },
    });
    final before = closed.fingerprint;
    await show(
      tester,
      {'done', 'unknown', 'backlog-row'},
      reviewPlan: closed,
      persian: true,
      scope: SprintReviewScope.closed,
      enableCopy: true,
    );
    await tester.tap(find.text('کپی مرور'));
    await tester.pump();
    expect(
      copied.last,
      'فقط نتایج همین نما\nاسپرینت بسته: 2 · ۱۴۰۵/۰۹/۱۵ – ۱۴۰۵/۰۹/۲۲'
      ' · تمام: 1؛ ناتمام: 0؛ نامعلوم: 1',
    );
    expect(closed.fingerprint, before);
  });

  test('counts only visible view membership before applying search', () {
    final phases = SprintPlan.read({
      SprintPlan.metadataKey: {
        'version': 1,
        'sprints': [
          {
            'id': 'planned', 'name': 'Planned', 'phase': 'planned',
            'start': '2026-12-06', 'end': '2026-12-13',
          },
          {
            'id': 'active', 'name': 'Active', 'phase': 'active',
            'start': '2026-12-06', 'end': '2026-12-13',
          },
          {
            'id': 'closed', 'name': 'Closed', 'phase': 'closed',
            'start': '2026-12-06', 'end': '2026-12-13',
            'closedTotal': 1, 'closedDone': 1,
            'closedCompletion': {'done': true},
          },
        ],
        'assignments': {
          'planned-row': 'planned', 'active-row': 'active',
          'done': 'closed', 'outside': 'planned',
        },
      },
    });
    final before = phases.fingerprint;
    expect(countSprintReviewRows(phases, {'planned-row', 'active-row', 'done', 'backlog'}), {
      SprintReviewScope.all: 4,
      SprintReviewScope.planning: 4,
      SprintReviewScope.active: 1,
      SprintReviewScope.planned: 1,
      SprintReviewScope.closed: 1,
      SprintReviewScope.backlog: 1,
    });
    expect(countSprintReviewRows(phases, {'backlog'}), {
      SprintReviewScope.all: 1,
      SprintReviewScope.planning: 1,
      SprintReviewScope.active: 0,
      SprintReviewScope.planned: 0,
      SprintReviewScope.closed: 0,
      SprintReviewScope.backlog: 1,
    });
    expect(phases.fingerprint, before);
  });

  testWidgets('plans from current rows without replacing a filtered next sprint', (tester) async {
    final planned = plan.create(const Sprint(
      id: 'later',
      name: 'دورهٔ دیرتر',
      start: '2026-12-20',
      end: '2026-12-27',
    ),).assign('later-row', 'later');
    const visible = {'in-sprint', 'backlog-row', 'later-row'};
    final before = planned.fingerprint;

    await show(tester, visible, scope: SprintReviewScope.planning, reviewPlan: planned);
    expect(find.byKey(const ValueKey('in-sprint')), findsOneWidget);
    expect(find.byKey(const ValueKey('backlog-row')), findsOneWidget);
    expect(find.byKey(const ValueKey('later-row')), findsNothing);
    expect(find.byKey(const ValueKey('outside')), findsNothing);

    await show(
      tester, {...visible, 'outside'}, scope: SprintReviewScope.planning, reviewPlan: planned,
    );
    expect(find.byKey(const ValueKey('outside')), findsOneWidget);
    expect(find.byKey(const ValueKey('later-row')), findsNothing);
    expect(planned.fingerprint, before);
  });

  testWidgets('orders and labels visible periods in planning and its copy',
      (tester) async {
    final planned = SprintPlan.read({
      SprintPlan.metadataKey: {
        'version': 1,
        'sprints': [
          {
            'id': 'next', 'name': 'کار بعد', 'phase': 'planned',
            'start': '2026-12-13', 'end': '2026-12-20',
          },
          {
            'id': 'last', 'name': 'کار قبلی', 'phase': 'closed',
            'start': '2026-12-01', 'end': '2026-12-06',
            'closedTotal': 1, 'closedDone': 1,
            'closedCompletion': {'in-sprint': true},
          },
          {
            'id': 'active', 'name': 'کار فعال', 'phase': 'active',
            'start': '2026-12-06', 'end': '2026-12-13',
          },
        ],
        'assignments': {'outside': 'next', 'in-sprint': 'last', 'active-row': 'active'},
      },
    });
    final copied = <String>[];
    final messenger = tester.binding.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') {
        copied.add((call.arguments as Map)['text'] as String);
      }
      return null;
    });
    addTearDown(() => messenger.setMockMethodCallHandler(SystemChannels.platform, null));

    final initial = planned.fingerprint;
    const visible = {'backlog-row', 'in-sprint', 'outside', 'active-row'};
    await show(
      tester, visible, scope: SprintReviewScope.planning, reviewPlan: planned,
      enableCopy: true,
    );
    expect(find.text('اسپرینت بعدی · کار بعد'), findsOneWidget);
    expect(find.text('آخرین اسپرینت بسته‌شده · کار قبلی'), findsOneWidget);
    double top(String id) =>
        tester.getTopLeft(find.byKey(ValueKey(id))).dy;
    expect(top('active-row'), lessThan(top('outside')));
    expect(top('outside'), lessThan(top('in-sprint')));
    expect(top('in-sprint'), lessThan(top('backlog-row')));
    expect(copied, isEmpty);
    await tester.tap(find.text('کپی مرور'));
    await tester.pump();
    expect(copied.single, contains('کار بعد · اسپرینت بعدی: 1'));
    expect(copied.single, contains('کار قبلی · آخرین اسپرینت بسته‌شده: 1'));
    final copy = copied.single;
    expect(copy.indexOf('کار فعال'), lessThan(copy.indexOf('کار بعد')));
    expect(copy.indexOf('کار بعد'), lessThan(copy.indexOf('کار قبلی')));
    expect(copy.indexOf('کار قبلی'), lessThan(copy.indexOf('بک‌لاگ')));

    await show(tester, visible, reviewPlan: planned);
    expect(top('backlog-row'), lessThan(top('active-row')));
    expect(find.text('کار بعد'), findsOneWidget);
    expect(find.text('کار قبلی'), findsOneWidget);
    expect(find.textContaining('اسپرینت بعدی'), findsNothing);
    expect(planned.fingerprint, initial);
  });

  testWidgets('shows only current rows, with sprint and backlog labels', (tester) async {
    await show(tester, {'in-sprint', 'backlog-row', 'unloaded'});
    expect(find.text('آماده‌سازی ۱۲'), findsOneWidget);
    expect(find.text('اسپرینت ۱۲'), findsOneWidget);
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

  testWidgets('renders civil dates in Jalali only for rows in this review', (tester) async {
    await show(tester, {'in-sprint', 'backlog-row'}, persian: true);
    expect(find.text('۱۴۰۵/۰۹/۱۵ – ۱۴۰۵/۰۹/۲۲'), findsOneWidget);
    expect(find.textContaining('۱۴۰۵/۰۹/۲۹'), findsNothing);
    expect(plan.fingerprint, initialPlan);

    await show(tester, {'in-sprint'});
    expect(find.text('2026-12-06 – 2026-12-13'), findsOneWidget);
    expect(find.text('۱۴۰۵/۰۹/۱۵ – ۱۴۰۵/۰۹/۲۲'), findsNothing);
    expect(formatSprintReviewDay('2026-02-31', persian: true), isNull);
  });

  test('legacy sprint counters are not a row-level completion snapshot', () {
    const legacy = Sprint(
      id: 'closed', name: 'Closed', start: '2026-12-06', end: '2026-12-13',
      phase: SprintPhase.closed, closedTotal: 1, closedDone: 1,
    );
    const recorded = Sprint(
      id: 'recorded', name: 'Recorded', start: '2026-12-06', end: '2026-12-13',
      phase: SprintPhase.closed, closedTotal: 2, closedDone: 1,
      closedCompletion: {'done': true, 'unfinished': false},
    );
    expect(sprintCompletionAtClose(legacy, 'done'), isNull);
    expect(sprintCompletionAtClose(recorded, 'done'), isTrue);
    expect(sprintCompletionAtClose(recorded, 'unfinished'), isFalse);
    expect(sprintCompletionAtClose(recorded, 'not-recorded'), isNull);
    expect(sprintCompletionAtClose(plan.active, 'done'), isNull);
  });

  testWidgets('shows only saved closed results in RTL, without assuming missing history', (tester) async {
    final closed = SprintPlan.read({
      SprintPlan.metadataKey: {
        'version': 1,
        'sprints': [
          {
            'id': 'closed', 'name': 'اسپرینت بسته', 'phase': 'closed',
            'start': '2026-12-06', 'end': '2026-12-13',
            'closedTotal': 3, 'closedDone': 2,
            'closedCompletion': {'done': true, 'unfinished': false, 'outside': true},
          },
        ],
        'assignments': {
          'done': 'closed', 'unfinished': 'closed', 'unknown': 'closed', 'outside': 'closed',
        },
      },
    });
    final before = closed.fingerprint;
    await tester.binding.setSurfaceSize(const Size(320, 620));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await show(
      tester, {'done', 'unfinished', 'unknown', 'backlog-row'},
      reviewPlan: closed, persian: true, scope: SprintReviewScope.closed,
    );
    expect(find.text('تمام: 1؛ ناتمام: 1؛ نامعلوم: 1'), findsOneWidget);

    Finder row(String id) => find.byKey(ValueKey(id));
    expect(find.descendant(of: row('done'), matching: find.text('انجام‌شده در زمان بستن')), findsOneWidget);
    expect(find.descendant(of: row('unfinished'), matching: find.text('ناتمام در زمان بستن')), findsOneWidget);
    expect(find.descendant(of: row('unknown'), matching: find.text('نتیجه ثبت نشده')), findsOneWidget);
    expect(find.descendant(of: row('backlog-row'), matching: find.text('نتیجه ثبت نشده')), findsNothing);
    expect(row('outside'), findsNothing);
    expect(tester.takeException(), isNull);
    final opened = <String>[];
    await show(tester, {'done', 'unfinished', 'unknown', 'backlog-row'},
        reviewPlan: closed, scope: SprintReviewScope.closed,
        outcome: SprintCloseOutcome.unfinished, onOpen: opened.add,);
    expect(find.text('تمام: 0؛ ناتمام: 1؛ نامعلوم: 0'), findsOneWidget);
    expect(row('done'), findsNothing);
    expect(row('unfinished'), findsOneWidget);
    expect(row('unknown'), findsNothing);
    expect(row('backlog-row'), findsNothing);
    await tester.tap(row('unfinished'));
    expect(opened, ['unfinished']);

    await show(tester, {'done', 'unfinished', 'unknown'},
        reviewPlan: closed, outcome: SprintCloseOutcome.unknown,);
    expect(row('unknown'), findsOneWidget);
    expect(row('done'), findsNothing);

    await show(tester, {'done'}, reviewPlan: closed, outcome: SprintCloseOutcome.unknown);
    expect(find.text('نتیجه‌ای در این نما نیست'), findsOneWidget);
    expect(closed.fingerprint, before);
  });

  testWidgets('filters active sprint and backlog within the same visible membership', (tester) async {
    final opened = <String>[];
    await show(tester, {'in-sprint', 'backlog-row'}, scope: SprintReviewScope.active, onOpen: opened.add);
    expect(find.text('آماده‌سازی ۱۲'), findsOneWidget);
    expect(find.text('ارسال'), findsNothing);
    await tester.tap(find.text('آماده‌سازی ۱۲'));
    expect(opened, ['in-sprint']);

    await show(tester, {'in-sprint', 'backlog-row'}, scope: SprintReviewScope.backlog);
    expect(find.text('آماده‌سازی ۱۲'), findsNothing);
    expect(find.text('ارسال'), findsOneWidget);
    await show(tester, {'backlog-row'}, scope: SprintReviewScope.active);
    expect(find.text('این محدوده کار ندارد'), findsOneWidget);
    expect(find.text('نباید دیده شود'), findsNothing);
    expect(plan.fingerprint, initialPlan);
  });

  testWidgets('reviews planned and closed rows without including hidden or backlog rows', (tester) async {
    final twoPhases = SprintPlan.read({
      SprintPlan.metadataKey: {
        'version': 1,
        'sprints': [
          {
            'id': 'planned', 'name': 'پکیج ۱۲', 'phase': 'planned',
            'start': '2026-12-06', 'end': '2026-12-13',
          },
          {
            'id': 'closed', 'name': 'اسپرینت بسته', 'phase': 'closed',
            'start': '2026-12-06', 'end': '2026-12-13',
            'closedTotal': 1, 'closedDone': 1,
            'closedCompletion': {'done': true},
          },
        ],
        'assignments': {
          'planned-row': 'planned', 'done': 'closed', 'outside': 'planned',
        },
      },
    });
    final before = twoPhases.fingerprint;
    const visible = {'planned-row', 'done', 'backlog-row'};
    Finder row(String id) => find.byKey(ValueKey(id));

    await show(
      tester, visible, reviewPlan: twoPhases,
      scope: SprintReviewScope.planned, bySprint: true, query: 'پكيج ١٢',
    );
    expect(row('planned-row'), findsOneWidget);
    expect(row('done'), findsNothing);
    expect(row('outside'), findsNothing);
    expect(row('backlog-row'), findsNothing);

    await show(
      tester, visible, reviewPlan: twoPhases,
      scope: SprintReviewScope.closed, outcome: SprintCloseOutcome.finished,
    );
    expect(row('done'), findsOneWidget);
    expect(row('planned-row'), findsNothing);
    expect(row('outside'), findsNothing);
    expect(row('backlog-row'), findsNothing);

    await show(
      tester, {'planned-row'}, reviewPlan: twoPhases, scope: SprintReviewScope.closed,
    );
    expect(find.text('این محدوده کار ندارد'), findsOneWidget);
    expect(twoPhases.fingerprint, before);
  });

  testWidgets('orders only visible rows by sprint start and keeps tied rows and backlog', (tester) async {
    final orderedPlan = plan
        .assign('planned-row', 'hidden')
        .assign('second-active', 'sprint');
    final before = orderedPlan.fingerprint;
    const visible = {'backlog-row', 'in-sprint', 'planned-row', 'second-active'};
    List<String> visibleOrder() => tester
        .widgetList<ListTile>(find.byType(ListTile))
        .map((tile) => (tile.key! as ValueKey<String>).value)
        .toList();

    await show(tester, visible, reviewPlan: orderedPlan);
    expect(visibleOrder(), visible.toList());
    await show(
      tester, visible, reviewPlan: orderedPlan, order: SprintReviewOrder.startNew,
    );
    expect(visibleOrder(), ['planned-row', 'in-sprint', 'second-active', 'backlog-row']);
    await show(
      tester, visible, reviewPlan: orderedPlan, order: SprintReviewOrder.startOld,
    );
    expect(visibleOrder(), ['in-sprint', 'second-active', 'planned-row', 'backlog-row']);
    await show(
      tester, visible, reviewPlan: orderedPlan, order: SprintReviewOrder.startOld,
      scope: SprintReviewScope.planned, bySprint: true, query: 'پنهان',
    );
    expect(visibleOrder(), ['planned-row']);
    expect(find.byKey(const ValueKey('outside')), findsNothing);
    expect(orderedPlan.fingerprint, before);
  });

  testWidgets('sorts visible sprint names numerically and keeps backlog last',
      (tester) async {
    final orderedPlan = plan
        .create(
          const Sprint(
            id: 'small',
            name: 'اسپرینت ۲',
            start: '2027-01-15',
            end: '2027-01-22',
          ),
        )
        .assign('small-row', 'small')
        .assign('second-active', 'sprint');
    final before = orderedPlan.fingerprint;
    const visible = {'backlog-row', 'in-sprint', 'small-row', 'second-active'};
    List<String> visibleOrder() => tester
        .widgetList<ListTile>(find.byType(ListTile))
        .map((tile) => (tile.key! as ValueKey<String>).value)
        .toList();

    await show(
      tester, visible, reviewPlan: orderedPlan,
      order: SprintReviewOrder.nameAscending,
    );
    expect(visibleOrder(), ['small-row', 'in-sprint', 'second-active', 'backlog-row']);
    await show(
      tester, visible, reviewPlan: orderedPlan,
      order: SprintReviewOrder.nameDescending,
    );
    expect(visibleOrder(), ['in-sprint', 'second-active', 'small-row', 'backlog-row']);
    expect(find.byKey(const ValueKey('outside')), findsNothing);
    expect(orderedPlan.fingerprint, before);
  });

  testWidgets('sorts task titles only in their original sprint slots',
      (tester) async {
    final orderedPlan = plan
        .assign('planned-row', 'hidden')
        .assign('small-title', 'sprint')
        .assign('not-loaded', 'sprint');
    final before = orderedPlan.fingerprint;
    const visible = {
      'not-loaded', 'planned-row', 'in-sprint', 'backlog-row', 'small-title',
    };
    List<String> visibleOrder() => tester
        .widgetList<ListTile>(find.byType(ListTile))
        .map((tile) => (tile.key! as ValueKey<String>).value)
        .toList();

    await show(
      tester,
      visible,
      reviewPlan: orderedPlan,
      order: SprintReviewOrder.taskAscending,
    );
    expect(visibleOrder(), [
      'small-title', 'planned-row', 'in-sprint', 'backlog-row', 'not-loaded',
    ]);
    await show(
      tester,
      visible,
      reviewPlan: orderedPlan,
      order: SprintReviewOrder.taskDescending,
    );
    expect(visibleOrder(), [
      'in-sprint', 'planned-row', 'small-title', 'backlog-row', 'not-loaded',
    ]);
    expect(find.byKey(const ValueKey('outside')), findsNothing);
    expect(orderedPlan.fingerprint, before);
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

  testWidgets('searches visible sprint names without trying task titles or hidden sprints', (tester) async {
    await show(tester, {'in-sprint', 'also-in-sprint', 'backlog-row'}, bySprint: true, query: 'اسپرينت ١٢');
    expect(find.text('نتیجه: 1 اسپرینت، 2 تسک'), findsOneWidget);
    expect(find.text('آماده‌سازی ۱۲'), findsOneWidget);
    expect(find.text('ارسال'), findsNothing);
    expect(find.text('نباید دیده شود'), findsNothing);

    await show(tester, {'in-sprint'}, bySprint: true, query: 'آماده سازی');
    expect(find.text('نتیجه: 1 اسپرینت، 2 تسک'), findsNothing);
    expect(find.text('اسپرینت هم‌نام در این نما نیست'), findsOneWidget);
    await show(tester, {'in-sprint'}, bySprint: true, query: 'پنهان');
    expect(find.text('اسپرینت هم‌نام در این نما نیست'), findsOneWidget);
    expect(find.text('اسپرینت پنهان'), findsNothing);
    expect(plan.fingerprint, initialPlan);
  });

  testWidgets('searches stored titles, not the label for empty or unloaded rows',
      (tester) async {
    const visible = {'in-sprint', 'unloaded', 'empty-title', 'literal-untitled'};
    Finder row(String id) => find.byKey(ValueKey(id));

    await show(tester, visible);
    expect(row('unloaded'), findsOneWidget);
    expect(row('empty-title'), findsOneWidget);

    await show(tester, visible, query: 'بدون عنوان');
    expect(row('literal-untitled'), findsOneWidget);
    expect(row('unloaded'), findsNothing);
    expect(row('empty-title'), findsNothing);
    expect(row('in-sprint'), findsNothing);

    await show(
      tester,
      {'unloaded', 'empty-title'},
      query: 'بدون عنوان',
    );
    expect(find.text('تسکی مطابق جست‌وجو نیست'), findsOneWidget);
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
