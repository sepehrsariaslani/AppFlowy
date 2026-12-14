import 'dart:async';
import 'dart:io';

import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/calendar/application/calendar_month_memory.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_tree.dart';
import 'package:appflowy/plugins/database/application/row/task_dependency_graph.dart';
import 'package:appflowy/plugins/database/tab_bar/database_view_clipboard_policy.dart';
import 'package:appflowy/plugins/database/tab_bar/database_view_rename_policy.dart';

Future<void> main() async {
  await checkAsync('renames the original selected view once after authoritative reread', () async {
    const original = (id: 'board', name: 'برد', locked: false);
    final writes = <String>[];
    final rename = DatabaseViewRename(
      viewId: 'board',
      stillCurrent: () => true,
      readCurrent: () async => original,
      writeName: (name) async {
        writes.add(name);
        return true;
      },
    );

    expect(await rename.prepare(), original);
    expect(await rename.save(original, '  برد فروشگاه  '), DatabaseViewRenameResult.saved);
    expect(await rename.save(original, 'برد'), DatabaseViewRenameResult.unchanged);
    expect(writes.join(), 'برد فروشگاه');
  });

  await checkAsync('does not write a remotely renamed or locked view', () async {
    const original = (id: 'board', name: 'برد', locked: false);
    DatabaseViewRenameSnapshot? latest = (id: 'board', name: 'نام هم‌تیمی', locked: false);
    final rename = DatabaseViewRename(
      viewId: 'board',
      stillCurrent: () => true,
      readCurrent: () async => latest,
      writeName: (_) async => throw StateError('Unexpected write'),
    );

    expect(await rename.save(original, 'نام محلی'), DatabaseViewRenameResult.conflict);
    latest = (id: 'board', name: 'برد', locked: true);
    expect(await rename.save(original, 'نام محلی'), DatabaseViewRenameResult.unavailable);
    latest = (id: 'another', name: 'برد', locked: false);
    expect(await rename.prepare(), null);
    latest = null;
    expect(await rename.prepare(), null);
  });

  await checkAsync('switching tabs during an authoritative read prevents the old save', () async {
    const original = (id: 'board', name: 'برد', locked: false);
    final read = Completer<DatabaseViewRenameSnapshot?>();
    var active = true;
    var wrote = false;
    final rename = DatabaseViewRename(
      viewId: 'board',
      stillCurrent: () => active,
      readCurrent: () => read.future,
      writeName: (_) async {
        wrote = true;
        return true;
      },
    );
    final save = rename.save(original, 'نام دیگر');

    active = false;
    read.complete(original);
    expect(await save, DatabaseViewRenameResult.unavailable);
    expect(wrote, false);
  });

  check('filters flat parents and children inside already visible rows without editing relationships', () {
    final tree = SubItemTree.empty().move('child', 'parent').move('grandchild', 'child');
    final rows = ['child', 'parent', 'other', 'grandchild'];
    String show(List<SubItemEntry> values) =>
        values.map((entry) => '${entry.id}:${entry.childCount}').join(',');

    expect(show(tree.project(rows, {}, flat: true, include: SubItemInclude.parents)), 'parent:1,other:0');
    expect(show(tree.project(rows, {}, flat: true, include: SubItemInclude.children)), 'child:0,grandchild:0');
    expect(show(tree.project(['parent'], {}, flat: true, include: SubItemInclude.parents)), 'parent:0');
    expect(show(tree.project(['child'], {}, flat: true, include: SubItemInclude.parents)), '');
    expect(show(tree.project(rows, {'parent'}, include: SubItemInclude.children)), 'parent:1,other:0');
    expect(tree.parents['grandchild'], 'child');
  });

  check('restores a calendar civil month without crossing account or workspace boundaries', () {
    final key = calendarMonthKey(accountId: '5', workspaceId: 'ws', viewId: 'calendar')!;
    final next = calendarMonthKey(accountId: '9', workspaceId: 'ws', viewId: 'calendar')!;
    expect(calendarMonthKey(accountId: '0', workspaceId: 'ws', viewId: 'calendar'), null);
    expect(calendarMonthKey(accountId: '5', workspaceId: null, viewId: 'calendar'), null);
    final session = CalendarMonthSession();
    expect(session.observe(null), false);
    expect(session.observe(key), true);
    final initial = session.revision;
    expect(session.matches(key, initial), true);
    session.navigate();
    expect(session.matches(key, initial), false);
    expect(session.canRestore, false);
    expect(session.observe(next), false);
    expect(session.key, null);
    expect(session.observe(key), false);

    final day = parseCalendarMonthAnchor('2026-03-21')!;
    expect(formatCalendarMonthAnchor(day), '2026-03-21');
    expect(calendarPageForMonthAnchor(day, isPersian: true, lastPage: 99999), (1405 - 1) * 12);
    expect(calendarPageForMonthAnchor(day, isPersian: false, lastPage: 99999), (2026 - 1) * 12 + 2);
    expect(calendarPageForMonthAnchor(day, isPersian: false, lastPage: 10), null);
    expect(parseCalendarMonthAnchor('2026-02-29'), null);
  });

  check('flattens the existing visible sub-items in input order without changing folds', () {
    final tree = SubItemTree.empty().move('child', 'parent');
    final folded = {'parent'};
    final rows = ['other', 'child', 'parent'];
    String order(List<SubItemEntry> entries) =>
        entries.map((entry) => '${entry.id}:${entry.depth}:${entry.childCount}').join(',');

    expect(order(tree.project(rows, folded)), 'other:0:0,parent:0:1');
    expect(order(tree.project(rows, folded, flat: true)), 'other:0:0,child:0:0,parent:0:0');
    expect(order(tree.project(['child'], folded, flat: true)), 'child:0:0');
    expect(order(tree.project(['parent'], folded, flat: true)), 'parent:0:0');
    expect(order(tree.project(rows, folded)), 'other:0:0,parent:0:1');
    expect(tree.parents['child'], 'parent');
    expect(folded.contains('parent'), true);
  });

  const evaluator = FormulaExpressionEvaluator();
  check('reports stable formula diagnostic keys and arguments in plain Dart', () {
    try {
      evaluator.bindPropertyNames('prop("هزینه")', const {});
      throw StateError('Expected an unknown property error');
    } on FormatException catch (error) {
      expect(error.message, 'databaseFormulaError.propertyMissing: property=هزینه');
    }
    try {
      evaluator.evaluate('1 / 0', propertyValue: (_) => null);
      throw StateError('Expected a division-by-zero error');
    } on FormatException catch (error) {
      expect(error.message, 'databaseFormulaError.divisionByZero');
    }
  });
  check('accepts only the private route to the exact database tab', () {
    String? validate(String url) => validateDatabaseViewClipboardUrl(
      url, workspaceId: 'private-workspace', viewId: 'timeline-tab',
    );
    expect(validate('https://workspace.example.test/app/private-workspace/timeline-tab'),
        'https://workspace.example.test/app/private-workspace/timeline-tab',);
    expect(validate('https://workspace.example.test/app/private-workspace/parent'), null);
    expect(validate('https://workspace.example.test/app/another/timeline-tab'), null);
    expect(validate('https://workspace.example.test/app/private-workspace/timeline-tab?token=x'), null);
    expect(validate('https://user@workspace.example.test/app/private-workspace/timeline-tab'), null);
    expect(validate('javascript:alert(1)'), null);
  });
  check('projects only visible dated dependency conflicts without changing the graph', () {
    final graph = TaskDependencyGraph.empty()
        .change('task', 'before', add: true)
        .change('task', 'hidden', add: true);
    final morning = DateTime(2026, 12, 4, 9);
    final noon = DateTime(2026, 12, 4, 12);
    final dates = <String, TaskScheduleDates>{
      'before': (start: morning, end: noon, startTimed: true, endTimed: true),
      'task': (start: morning, end: noon, startTimed: true, endTimed: true),
    };
    expect(graph.scheduleConflicts(dates).length, 1);
    expect(graph.scheduleConflicts(dates).single, (prerequisiteId: 'before', taskId: 'task'));
    dates['task'] = (start: noon, end: noon, startTimed: true, endTimed: true);
    expect(graph.scheduleConflicts(dates).length, 0);
    dates['task'] = (start: noon, end: noon, startTimed: false, endTimed: false);
    expect(graph.scheduleConflicts(dates).length, 1);
    expect(graph.setEnabled(false).scheduleConflicts(dates).length, 0);
    expect(graph.before('task').contains('hidden'), true);
  });

  Object? evaluate(String source) => evaluator.evaluate(
        source,
        propertyValue: (_) => null,
      );

  check('keeps mean and average accurate after offsetting large values', () {
    expect(evaluate('mean([1, 2, 3], 4, 5)'), 3);
    expect(
      evaluate('mean(toNumber("1e16"), toNumber("۳"), -toNumber("1e16"))'),
      1,
    );
    expect(
      evaluate('average(toNumber("1e16"), 3, -toNumber("1e16"))'),
      1,
    );
    expect(
      evaluate('mean(toNumber("1e308"), toNumber("1e308"), -toNumber("1e308"), -toNumber("1e308"))'),
      0,
    );
    expect(evaluate('mean(toNumber("1e308"), toNumber("1e308"))'), 1e308);
    expect(
      evaluate(
        'mean(toNumber("-1.7976931348623157e308"), toNumber("-1.7976931348623157e308"), toNumber("-1.7976931348623157e308"))',
      ),
      -double.maxFinite,
    );
  });

  check('retains a small amount between large cancelling formula values', () {
    const expression = 'sum(toNumber("1e16"), prop("Price"), -toNumber("1e16"))';
    expect(evaluator.evaluate(expression, propertyValue: (_) => 3.25), 3.25);
    expect(evaluator.evaluate(expression, propertyValue: (_) => null), 0);
    expect(evaluate('sum([-toNumber("1e16"), toNumber("1e16"), toNumber("۳")])'), 3);
    expect(evaluate('sum([])'), 0);
  });

  check('cancels a temporary overflow in sum without showing infinity', () {
    expect(
      evaluate('sum(toNumber("1e308"), toNumber("1e308"), -toNumber("1e308"), -toNumber("1e308"), 3)'),
      3,
    );
    expect(evaluate('sum(toNumber("1e308"), toNumber("1e308"))'), null);
  });

  check('does not overflow a finite median or round subnormal inputs twice', () {
    expect(evaluate('median([1, 2, 3], 4)'), 2.5);
    expect(evaluate('median([toNumber("1e308"), toNumber("1e308")])'), 1e308);
    expect(evaluate('median([toNumber("-1e308"), toNumber("-1e308")])'), -1e308);
    expect(evaluate('median([toNumber("-1e308"), toNumber("1e308")])'), 0);
    expect(
      evaluate('median([toNumber("5e-324"), toNumber("5e-324")])'),
      double.minPositive,
    );
  });

  check('rounds to whole-number places and uses the same half ties as Web', () {
    expect(evaluate('round(1234, -2)'), 1200);
    expect(evaluate('round(1250, -2)'), 1300);
    expect(evaluate('round(-1250, -2)'), -1200);
    expect(evaluate('round(-1250.1, -2)'), -1300);
    expect(evaluate('round(49.99, -2)'), 0);
    expect(evaluate('round(1234567890123456, -3)'), 1234567890123000);
    expect(evaluate('round(toNumber("۱۲۳۴"), -2)'), 1200);
    expect(evaluate('round(toNumber("1e308"), -308)'), 1e308);
    expect(evaluate('round(toNumber("1e308"), -100000)'), 0);
  });

  check('preserves precise decimal cases and the sign of rounded zero', () {
    expect(evaluate('round(1.005, 2)'), 1.01);
    expect(evaluate('round(-1.005, 2)'), -1);
    expect(evaluate('round(-2.5)'), -2);
    expect(evaluate('round(9007199254740991, 15)'), 9007199254740991);
    expect((evaluate('round(-50, -2)') as double).isNegative, true);
    expect(evaluate('round(prop("missing"), -2)'), null);
  });

  check('converts imported Persian and Arabic numeric text as Web does', () {
    expect(evaluate('toNumber("۱٬۲۵۰٫۵")'), 1250.5);
    expect(evaluate('toNumber("  −١٢٣٫٤٥  ")'), -123.45);
    expect(evaluate('toNumber("۰")'), 0);
    expect(evaluate('toNumber("٫۵")'), 0.5);
    expect(evaluate('toNumber("+۱۲,۳۴۵٫۶e-1")'), 1234.56);
    expect(evaluate('toNumber("1,234,567.50")'), 1234567.5);
    expect(evaluate('toNumber("0x20")'), 32);
    expect(evaluate('toNumber("0b10")'), 2);
    expect(evaluate('toNumber("0o12")'), 10);
    final imported = evaluator.evaluate(
      'prop("Budget").toNumber() * prop("Qty")',
      propertyValue: (id) => id == 'Budget' ? '۱٬۲۵۰٫۵' : 4,
    );
    expect(imported, 5002);
  });

  check('keeps invalid or excessively long numeric text empty without guessing', () {
    for (final input in [
      '', '۱٬۲', '12,34', ',123', '1,,234', '۱٫۲٫۳', '۱۲ ریال',
      '٢e999', '۰x۲۰', '0b2', 'Infinity',
    ]) {
      expect(evaluate('toNumber("$input")'), null);
    }
    expect(evaluate('toNumber(prop("missing"))'), null);
    final oversized = List.filled(100001, '۱').join();
    expect(evaluator.evaluate('toNumber(prop("Large"))', propertyValue: (_) => oversized), null);
  });

  check('preserves boolean, date and text coercion outside explicit conversion', () {
    expect(evaluate('toNumber(true)'), 1);
    expect(evaluate('toNumber(false)'), 0);
    final date = DateTime.utc(2024, 7, 10, 14, 5, 10);
    final later = date.add(const Duration(days: 1));
    expect(evaluator.evaluate(
      'toNumber(prop("date"))',
      propertyValue: (_) => FormulaDateRangeValue(start: date, end: later),
    ), date.millisecondsSinceEpoch,);
    expect(evaluate('toNumber("۲".style("b"))'), 2);
    expect(evaluate('abs("1,5")'), 1.5);
  });

  check('keeps valid formula destinations and Persian labels with styles', () {
    final first = evaluate(
      'link("شرح کار", "https://example.com/brief").style("b")',
    ) as FormulaRichText;
    expect(first.text, 'شرح کار');
    expect(first.runs.single.url, 'https://example.com/brief');
    expect(first.runs.single.styles.contains('b'), true);
    expect(
      evaluate('link("شرح کار", "http://example.com/brief") == "شرح کار"'),
      true,
    );
    expect(evaluate('link("", "https://example.com/brief")'), '');
  });

  check('invalid and non-web formula addresses remain plain text', () {
    for (final address in [
      '',
      '/brief',
      '//example.com/brief',
      'mailto:team@example.com',
      'tel:12345',
      'javascript:void(0)',
      'data:text/plain,hello',
      'https://user:pass@example.com',
      'https://example.com:70000/brief',
      'https://example.com/a b',
      'https://example.com/${List.filled(2050, 'a').join()}',
    ]) {
      expect(
        evaluator.evaluate(
          'link("جزئیات کار", prop("address"))',
          propertyValue: (_) => address,
        ),
        'جزئیات کار',
      );
      expect(formulaLinkUri(address), null);
    }
    expect(evaluate('link("جزئیات کار", prop("missing"))'), 'جزئیات کار');
  });

  check('keeps separate result links and leaves the separator unlinked', () {
    final result = evaluate(
      'link("الف", "https://example.com/one") + " / " + '
      'link("ب", "https://example.com/two")',
    ) as FormulaRichText;
    expect(result.text, 'الف / ب');
    expect(result.runs.length, 3);
    expect(result.runs[0].url, 'https://example.com/one');
    expect(result.runs[1].url, null);
    expect(result.runs[2].url, 'https://example.com/two');
  });

  check('deduplicates an imported list of 10,000 Persian task names', () {
    final titles = List.generate(10000, (index) => 'کار ${index + 1}');
    final imported = [...titles, titles.first, titles[319], titles.last];
    final result = evaluator.evaluate(
      'prop("Imported").unique()',
      propertyValue: (_) => imported,
    ) as List<Object?>;

    expect(result.length, titles.length);
    for (var index = 0; index < titles.length; index++) {
      expect(result[index], titles[index]);
    }
    expect(imported.length, titles.length + 3);
  });

  check('keeps the original styled link and native scalar equality', () {
    final result = evaluate(
      '[link("کار", "https://example.com/first").style("b"), "کار", '
      'link("کار", "https://example.com/second"), "دیگر"].unique()',
    ) as List<Object?>;
    final first = result.first as FormulaRichText;

    expect(result.length, 2);
    expect(first.text, 'کار');
    expect(first.runs.single.url, 'https://example.com/first');
    expect(first.runs.single.styles.contains('b'), true);
    expect(result.last, 'دیگر');

    final scalars = evaluator.evaluate(
      'unique(prop("Input"))',
      propertyValue: (_) => [false, false, null, 0, -0.0, true, null, '0'],
    ) as List<Object?>;
    expect(scalars.length, 5);
    expect(scalars[0], false);
    expect(scalars[1], null);
    expect(scalars[2], 0);
    expect(scalars[3], true);
    expect(scalars[4], '0');
  });

  check('preserves native equality for nested lists, dates and pages', () {
    final day = DateTime.utc(2026, 12, 5);
    final instant = DateTime.fromMillisecondsSinceEpoch(day.millisecondsSinceEpoch);
    final firstPage = FormulaPageReference(id: 'one', properties: const {});
    final samePage = FormulaPageReference(id: 'one', properties: const {'name': 'other'});
    final secondPage = FormulaPageReference(id: 'two', properties: const {});
    final distinct = evaluator.evaluate(
      'unique(prop("Input"))',
      propertyValue: (_) => [[1, 2], [1, 2], [2, 1], day, instant, firstPage, samePage, secondPage],
    ) as List<Object?>;

    expect(distinct.length, 5);
    expect(distinct[2], day);
    expect(identical(distinct[3], firstPage), true);
    expect(identical(distinct[4], secondPage), true);
  });

  check('stored single date precision never guesses from the underlying hour', () {
    final stored = DateTime(2026, 9, 24, 18, 40);
    final dateOnly = formulaDateFromStorage(stored, includeTime: false) as FormulaDateRangeValue;
    final timed = formulaDateFromStorage(stored, includeTime: true);
    final legacy = formulaDateFromStorage(stored);

    expect(identical(timed, stored), true);
    expect(identical(legacy, stored), true);
    expect(dateOnly.start, stored);
    expect(dateOnly.end, null);
    expect(dateOnly.includeTime, false);

    Object? shift(Object value) => evaluator.evaluate(
          'dateAdd(prop("Due"), 2, "hours")',
          propertyValue: (_) => value,
        );
    expect(shift(dateOnly), DateTime(2026, 9, 24, 2));
    expect(shift(timed), DateTime(2026, 9, 24, 20, 40));
    expect(shift(legacy), DateTime(2026, 9, 24, 20, 40));
  });

  check('whole-day shifts and dateStart retain hidden-time precision', () {
    final stored = formulaDateFromStorage(
      DateTime(2026, 9, 24, 18, 40),
      includeTime: false,
    );
    final result = evaluator.evaluate(
      'dateSubtract(dateStart(dateAdd(prop("Due"), 1, "days")), 30, "minutes")',
      propertyValue: (_) => stored,
    );
    expect(result, DateTime(2026, 9, 24, 23, 30));

    final days = evaluator.evaluate(
      'dateAdd(prop("Due"), 1, "days")',
      propertyValue: (_) => stored,
    ) as FormulaDateRangeValue;
    expect(days.includeTime, false);
    expect(days.start, DateTime(2026, 9, 25));
  });

  check('keeps existing raw timestamp and comparisons for a date-only property', () {
    final stored = DateTime(2026, 9, 24, 18, 40);
    final dateOnly = formulaDateFromStorage(stored, includeTime: false);
    Object? evaluateDate(String source) => evaluator.evaluate(
          source,
          propertyValue: (id) => id == 'DateOnly' ? dateOnly : stored,
        );
    expect(evaluateDate('timestamp(prop("DateOnly"))'), stored.millisecondsSinceEpoch);
    expect(evaluateDate('prop("DateOnly") == prop("Timed")'), true);
    expect(evaluateDate('prop("DateOnly") < prop("Timed")'), false);
    final label = FormulaExpressionEvaluator.displayValue(dateOnly);
    expect(label.contains(':'), false);
  });

  check('formats stored date-only deadlines at midnight without changing timestamps', () {
    final stored = DateTime(2026, 9, 24, 18, 40, 12);
    const format = 'formatDate(prop("Due"), "YYYY-MM-DD HH:mm:ss")';
    const timestamp = 'timestamp(prop("Due"))';
    Object? formula(String source, Object value) =>
        evaluator.evaluate(source, propertyValue: (_) => value);
    final dateOnly = formulaDateFromStorage(stored, includeTime: false);

    expect(formula(format, dateOnly), '2026-09-24 00:00:00');
    expect(formula(format, stored), '2026-09-24 18:40:12');
    expect(formula(timestamp, dateOnly), stored.millisecondsSinceEpoch);
    expect(
      formula(
        'formatDate(dateStart(prop("Due")), "YYYY-MM-DD HH:mm:ss")',
        FormulaDateRangeValue(start: stored, end: stored),
      ),
      '2026-09-24 18:40:12',
    );
  });

  check('returns an enabled clock otherwise midnight components', () {
    final raw = DateTime(2026, 9, 24, 18, 40, 12);
    final dateOnly = formulaDateFromStorage(raw, includeTime: false);
    for (final (component, expected) in [('hour', 18), ('minute', 40), ('second', 12)]) {
      final expression = '$component(prop("Due"))';
      expect(evaluator.evaluate(expression, propertyValue: (_) => dateOnly), 0);
      expect(evaluator.evaluate(expression, propertyValue: (_) => raw), expected);
    }
  });

  check('date-only formatting retains the end calendar date of a stored range', () {
    final start = DateTime(2026, 9, 24, 18, 40);
    final end = DateTime(2026, 9, 26, 9, 15);
    const format = 'formatDate(dateEnd(prop("Due")), "YYYY-MM-DD HH:mm")';
    Object? result(bool includeTime) => evaluator.evaluate(
          format,
          propertyValue: (_) => FormulaDateRangeValue(
            start: start,
            end: end,
            includeTime: includeTime,
          ),
        );
    expect(result(false), '2026-09-26 00:00');
    expect(result(true), '2026-09-26 09:15');
  });

  check('mixed ranges hide the date-only start clock while keeping a timed end', () {
    final hidden = formulaDateFromStorage(
      DateTime(2026, 9, 24, 18, 40),
      includeTime: false,
    );
    const range = 'dateRange(prop("Due"), parseDate("2026-09-26T09:15"))';
    Object? run(String source) => evaluator.evaluate(source, propertyValue: (_) => hidden);

    expect(run('dateStart($range)'), DateTime(2026, 9, 24));
    expect(run('dateEnd($range)'), DateTime(2026, 9, 26, 9, 15));
    expect(run('dateStart(dateAdd($range, 2, "hours"))'), DateTime(2026, 9, 24, 2));
  });

  check('mixed ranges hide the date-only end clock and keep the raw property', () {
    final original = DateTime(2026, 9, 26, 9, 15);
    final hidden = formulaDateFromStorage(original, includeTime: false);
    const range = 'dateRange(parseDate("2026-09-24T18:40"), prop("Due"))';
    Object? run(String source) => evaluator.evaluate(source, propertyValue: (_) => hidden);

    expect(run('dateStart($range)'), DateTime(2026, 9, 24, 18, 40));
    expect(run('dateEnd($range)'), DateTime(2026, 9, 26));
    expect(run('timestamp(prop("Due"))'), original.millisecondsSinceEpoch);
  });

  check('legacy same-precision ranges retain their existing endpoints', () {
    final start = DateTime(2026, 9, 24, 18, 40);
    final end = DateTime(2026, 9, 26, 9, 15);
    final range = evaluator.evaluate(
      'dateRange(prop("Start"), prop("End"))',
      propertyValue: (id) => id == 'Start' ? start : end,
    ) as FormulaDateRangeValue;

    expect(range.start, start);
    expect(range.end, end);
    expect(range.includeTime, null);
  });

  check('moves both ends of a formula-created date range', () {
    final value = 'dateRange(parseDate("2026-09-24T18:40"), parseDate("2026-09-26T09:15"))';
    final shifted = evaluate('dateAdd($value, 2, "hours")') as FormulaDateRangeValue;

    expect(shifted.start, DateTime(2026, 9, 24, 20, 40));
    expect(shifted.end, DateTime(2026, 9, 26, 11, 15));
    expect(evaluate('dateEnd(dateAdd($value, 2, "hours"))'), shifted.end);
    final earlier = evaluate('dateSubtract($value, 30, "minutes")') as FormulaDateRangeValue;
    expect(earlier.start, DateTime(2026, 9, 24, 18, 10));
    expect(earlier.end, DateTime(2026, 9, 26, 8, 45));
  });

  check('ignores hidden times only for explicitly date-only range endpoints', () {
    final stored = FormulaDateRangeValue(
      start: DateTime(2026, 9, 24, 18, 40),
      end: DateTime(2026, 9, 26, 9, 15),
      includeTime: false,
    );
    final moved = evaluator.evaluate(
      'dateSubtract(prop("Due"), 30, "minutes")',
      propertyValue: (_) => stored,
    ) as FormulaDateRangeValue;
    expect(moved.start, DateTime(2026, 9, 23, 23, 30));
    expect(moved.end, DateTime(2026, 9, 25, 23, 30));
    expect(moved.includeTime, true);

    final days = evaluator.evaluate(
      'dateAdd(prop("Due"), 1, "days")',
      propertyValue: (_) => stored,
    ) as FormulaDateRangeValue;
    expect(days.start, DateTime(2026, 9, 25));
    expect(days.end, DateTime(2026, 9, 27));
    expect(days.includeTime, false);
    expect(stored.start.hour, 18);
  });

  check('out-of-range and missing date shifts return empty', () {
    expect(evaluate('dateAdd(today(), 100000000, "years")'), null);
    expect(evaluate('dateAdd(today(), 400000, "years")'), null);
    expect(evaluate('dateAdd(today(), 195000000, "days")'), null);
    expect(evaluate('dateSubtract(today(), 4000000000, "hours")'), null);
    expect(evaluate('dateSubtract(prop("missing"), 1, "hours")'), null);
    expect(
      evaluate('dateAdd(dateRange(today(), today()), 400000, "years")'),
      null,
    );
  });

  check('hourly shifts preserve elapsed time across a repeated hour', () {
    final first = DateTime.utc(2024, 11, 3, 5, 30).toLocal();
    final shifted = evaluator.evaluate(
      'dateAdd(prop("Due"), 1, "hours")',
      propertyValue: (_) => first,
    ) as DateTime;
    expect(shifted.toUtc(), DateTime.utc(2024, 11, 3, 6, 30));
  });

  check('matches the web minute boundary before and after the Unix epoch', () {
    expect(evaluate('timestamp(fromTimestamp(1689024959999))'), 1689024900000);
    expect(evaluate('timestamp(fromTimestamp(1000))'), 0);
    expect(evaluate('timestamp(fromTimestamp(-1))'), -60000);
    expect(evaluate('timestamp(fromTimestamp(-60001))'), -120000);
  });

  check('does not jump to the other occurrence of a repeated local hour', () {
    final instant = DateTime.utc(2024, 11, 3, 6, 30, 59, 999);
    final minute = DateTime.utc(2024, 11, 3, 6, 30);

    expect(
      evaluate('timestamp(fromTimestamp(${instant.millisecondsSinceEpoch}))'),
      minute.millisecondsSinceEpoch,
    );
  });

  check('keeps missing values and out-of-range timestamps empty', () {
    expect(evaluate('fromTimestamp(prop("missing"))'), null);
    expect(evaluate('timestamp(fromTimestamp(prop("missing")))'), null);
    expect(evaluate('fromTimestamp(8640000000000001)'), null);
    expect(evaluate('fromTimestamp(-8640000000000001)'), null);
    expect(evaluate('timestamp(fromTimestamp(8640000000000001))'), null);
  });
  check('reads imported Gregorian ISO dates with Persian and Arabic digits', () {
    const original = '۲۰۲۴-۰۳-۰۱';
    final local = evaluator.evaluate(
      'parseDate(prop("ImportedDeadline"))',
      propertyValue: (_) => original,
    );
    expect(local, DateTime(2024, 3));
    expect(
      evaluate('timestamp(parseDate("٢٠٢٤-٠٧-١٠T١٧:٣٥:١٠.١٢٣+٠٣:٣٠"))'),
      DateTime.utc(2024, 7, 10, 14, 5, 10, 123).millisecondsSinceEpoch,
    );
    expect(
      evaluate('parseDate("۲۰۲۴-۰۳-۰۱") == parseDate("2024-03-01")'),
      true,
    );
  });

  check('still rejects invalid localized dates and separator guesses', () {
    for (final invalid in [
      '۲۰۲۳-۰۲-۲۹',
      '۲۰۲۴/۰۳/۰۱',
      '۲۰۲۴-۰۳-۰۱T09:30+۰۳:۸۰',
      '۲۰٬۲۴-۰۳-۰۱',
    ]) {
      expect(evaluate('parseDate("$invalid")'), null);
    }
  });

  check('rejects an excessively large imported date without guessing', () {
    final longFraction = List.filled(100001, '۰').join();
    expect(
      evaluator.evaluate(
        'parseDate(prop("ImportedDeadline"))',
        propertyValue: (_) => '۲۰۲۴-۰۳-۰۱T01:00:00.${longFraction}Z',
      ),
      null,
    );
  });

  check('matches the web parser for valid ISO dates and rejects rollover', () {
    final local = evaluate('parseDate("2024-02-29")') as DateTime;
    expect(local.year, 2024);
    expect(local.month, 2);
    expect(local.day, 29);
    expect(local.hour, 0);
    expect(
      evaluate('timestamp(parseDate("2024-07-10T17:35:10.123+03:30"))'),
      DateTime.utc(2024, 7, 10, 14, 5, 10, 123).millisecondsSinceEpoch,
    );
    expect(
      evaluate('timestamp(parseDate("2024-07-10T17:35-0400"))'),
      DateTime.utc(2024, 7, 10, 21, 35).millisecondsSinceEpoch,
    );
    expect(evaluate('parseDate("2023-02-29")'), null);
    expect(evaluate('parseDate("2024-04-31T12:00Z")'), null);
    expect(evaluate('parseDate("2024-06-15T24:01Z")'), null);
    expect(evaluate('parseDate("2024-06-15T09:30+02:80")'), null);
    expect(evaluate('parseDate("04/30/2024")'), null);
    expect(evaluate('parseDate(prop("missing"))'), null);
    expect(evaluate('parseDate(1710000000000)'), null);
  });
}

void expect(Object? actual, Object? expected) {
  if (actual != expected) throw StateError('Expected $expected, got $actual');
}

void check(String description, void Function() verify) {
  verify();
  stdout.writeln('PASS: $description');
}

Future<void> checkAsync(String description, Future<void> Function() verify) async {
  await verify();
  stdout.writeln('PASS: $description');
}
