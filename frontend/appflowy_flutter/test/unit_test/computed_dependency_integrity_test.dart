import 'dart:convert';

import 'package:appflowy/plugins/database/application/formula/formula_dependency_plan.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('Formula dependency path limits', () {
    FormulaDependencyPlan plan(Map<String, String> formulas) {
      return FormulaDependencyPlan.build(
        rootId: 'root',
        expression: formulas['root']!,
        formulaForField: (id) => formulas[id],
        rollupForField: (_) => null,
        fieldType: (id) =>
            formulas.containsKey(id) ? FieldType.RichText : null,
      );
    }

    Map<String, String> sharedGraph(int chainLength) => {
          'root': 'prop("shared") + prop("n1")',
          'shared': 'prop("tail")',
          'tail': '1',
          for (var i = 1; i <= chainLength; i++)
            'n$i': i == chainLength
                ? 'prop("shared")'
                : 'prop("n${i + 1}")',
        };

    test('reused subtree accepts a path of depth 32', () {
      final result = plan(sharedGraph(30));
      expect(
        result.evaluate(
          rowId: 'row',
          values: const {},
          relatedPages: const {},
        ),
        2,
      );
    });

    test('reused subtree cannot bypass longest path limit', () {
      expect(() => plan(sharedGraph(31)), throwsFormatException);
    });

    test('a direct circular dependency remains invalid', () {
      expect(
        () => plan({'root': 'prop("other")', 'other': 'prop("root")'}),
        throwsFormatException,
      );
    });

    test('unresolved related pages are not an empty relation', () {
      final result = FormulaDependencyPlan.build(
        rootId: 'root',
        expression: 'prop("relation").length()',
        formulaForField: (_) => null,
        rollupForField: (_) => null,
        fieldType: (id) =>
            id == 'relation' ? FieldType.Relation : null,
      );
      expect(
        () => result.evaluate(
          rowId: 'row',
          values: const {'relation': ['r1']},
          relatedPages: const {},
        ),
        throwsFormatException,
      );
      expect(
        result.evaluate(
          rowId: 'row',
          values: const {'relation': <String>[]},
          relatedPages: const {'relation': []},
        ),
        0,
      );
    });
  });

  group('Computed input and aggregation integrity', () {
    Object? aggregate(RollupAggregation operation, List<Object?> values,
            {int? total,}) =>
        RollupFieldService.aggregate(
          aggregation: operation,
          values: values,
          totalRelatedRows: total ?? values.length,
          typed: true,
        );

    test('an absent dependency differs from an explicitly empty cell', () {
      final plan = FormulaDependencyPlan.build(
        rootId: 'root',
        expression: 'prop("price")',
        formulaForField: (_) => null,
        rollupForField: (_) => null,
        fieldType: (id) => id == 'price' ? FieldType.Number : null,
      );
      expect(() => plan.evaluate(
        rowId: 'r', values: {}, relatedPages: {},
      ), throwsFormatException,);
      expect(plan.evaluate(
        rowId: 'r', values: {'price': null}, relatedPages: {},
      ), isNull,);
    });

    test('number decode preserves explicit empty, zero and Persian digits', () {
      Object? decode(String value) => RollupFieldService.parseCellValue(
        FieldType.Number, utf8.encode(value),
      );
      expect(decode(''), isNull);
      expect(decode('   '), isNull);
      expect(decode('0'), 0);
      expect(decode('۱۲٫۵'), 12.5);
      for (final value in ['broken', 'NaN', 'Infinity', '٬']) {
        expect(() => decode(value), throwsFormatException);
      }
    });

    test('physical numeric values do not coerce booleans or dates', () {
      for (final value in [true, DateTime.utc(2026), '12']) {
        expect(() => aggregate(RollupAggregation.sum, [1, value]),
          throwsFormatException,);
      }
      expect(aggregate(RollupAggregation.sum, [1, null, 2.5]), 3.5);
      expect(() => aggregate(RollupAggregation.sum, [1e308, 1e308]),
        throwsFormatException,);
    });

    test('empty wrong-typed payloads are not empty numeric or date cells', () {
      for (final invalid in <Object?>['', ' ', <Object?>[]]) {
        expect(() => aggregate(RollupAggregation.sum, [1, invalid]),
            throwsFormatException,);
        expect(() => aggregate(RollupAggregation.latestDate, [invalid]),
            throwsFormatException,);
      }
      expect(aggregate(RollupAggregation.sum, [null]), isNull);
      expect(aggregate(RollupAggregation.latestDate, [null]), isNull);
    });

    test('all rollup operations declare their logical result kind', () {
      for (final operation in RollupAggregation.values) {
        final expected = switch (operation) {
          RollupAggregation.showOriginal || RollupAggregation.showUnique =>
            RollupResultKind.list,
          RollupAggregation.percentEmpty || RollupAggregation.percentNotEmpty =>
            RollupResultKind.percentage,
          RollupAggregation.earliestDate || RollupAggregation.latestDate =>
            RollupResultKind.date,
          RollupAggregation.dateRange => RollupResultKind.dateRange,
          _ => RollupResultKind.number,
        };
        expect(operation.resultKind, expected);
      }
    });

    test('all aggregate operations reject truncated and surplus responses', () {
      for (final operation in RollupAggregation.values) {
        expect(() => aggregate(operation, [], total: 1), throwsFormatException);
        expect(() => aggregate(operation, [null], total: 0), throwsFormatException);
        expect(() => aggregate(operation, [], total: -1), throwsFormatException);
      }
      expect(aggregate(RollupAggregation.countAll, [null]), 1);
      expect(aggregate(RollupAggregation.percentEmpty, [null, 1]), 0.5);
    });

    test('date rollup rejects non-date payloads rather than ignoring them', () {
      final first = DateTime.utc(2026, 12, 3, 8);
      final last = DateTime.utc(2026, 12, 3, 20);
      for (final invalid in ['2026-12-03', 123, false]) {
        expect(() => aggregate(RollupAggregation.latestDate, [first, invalid]),
          throwsFormatException,);
      }
      expect(aggregate(RollupAggregation.latestDate, [first, null, last]), last);
    });

    test('native timestamp takes precedence over date-only display text', () {
      // TimestampCellDataPB field 2 is the optional int64 Unix timestamp.
      final data = TimestampCellDataPB.fromBuffer([16, 0])
        ..dateTime = '2026-12-03';
      expect(RollupFieldService.parseTimestampValue(data)?.millisecondsSinceEpoch, 0);
      expect(RollupFieldService.parseCellValue(
        FieldType.CreatedTime, data.writeToBuffer(),
      ), DateTime.fromMillisecondsSinceEpoch(0),);
    });

    test('legacy ISO timestamp is readable but malformed text is not empty', () {
      expect(RollupFieldService.parseTimestampValue(TimestampCellDataPB()), isNull);
      final data = TimestampCellDataPB(dateTime: '2026-12-03T08:30:00Z');
      expect(RollupFieldService.parseTimestampValue(data)?.toUtc(),
        DateTime.utc(2026, 12, 3, 8, 30),);
      data.dateTime = 'bad date';
      expect(() => RollupFieldService.parseTimestampValue(data), throwsFormatException);
    });
  });

  group('Rollup related page integrity', () {
    const first = FormulaPageReference(id: 'a', properties: {});
    const second = FormulaPageReference(id: 'b', properties: {});
    const loaded = {'a': first, 'b': second};

    test('deduplicates in relation order, not fetch order', () {
      expect(
        RollupFieldService.resolveRelatedPages(['b', 'a', 'b'], loaded),
        [second, first],
      );
    });

    test('missing or mismatched identities fail closed', () {
      expect(
        () => RollupFieldService.resolveRelatedPages(['a', 'c'], loaded),
        throwsFormatException,
      );
      expect(
        () => RollupFieldService.resolveRelatedPages(['a'], {'a': second}),
        throwsFormatException,
      );
    });

    test('source relation revalidation preserves order and rejects changes', () {
      RollupFieldService.requireSameRelationIds(['a', 'b', 'a'], ['a', 'b']);
      RollupFieldService.requireSameRelationIds([], []);
      for (final ids in <List<String>>[['b', 'a'], ['a'], ['a', 'b', 'c']]) {
        expect(() => RollupFieldService.requireSameRelationIds(['a', 'b'], ids),
            throwsFormatException,);
      }
    });

    test('an explicitly empty relation is valid', () {
      expect(RollupFieldService.resolveRelatedPages([], {}), isEmpty);
    });
  });

  group('Rollup typed distinct values', () {
    Object? aggregate(RollupAggregation operation, List<Object?> values) =>
        RollupFieldService.aggregate(
          aggregation: operation,
          values: values,
          totalRelatedRows: values.length,
          typed: true,
        );

    test('numbers, strings, and booleans are not display aliases', () {
      final values = <Object?>[1, 1.0, '1', false, 'false', 0, null];
      expect(aggregate(RollupAggregation.countUnique, values), 5);
      expect(
        aggregate(RollupAggregation.showUnique, values),
        [1, '1', false, 'false', 0],
      );
    });

    test('distinct instants on the same day remain distinct', () {
      final morning = DateTime.utc(2026, 12, 2, 8);
      final evening = DateTime.utc(2026, 12, 2, 20);
      expect(
        aggregate(RollupAggregation.countUnique, [
          morning,
          morning.toLocal(),
          evening,
        ]),
        2,
      );
    });

    test('date range endpoints affect uniqueness', () {
      final start = DateTime.utc(2026, 12, 2, 8);
      final first = FormulaDateRangeValue(
        start: start,
        end: DateTime.utc(2026, 12, 2, 9),
      );
      final second = FormulaDateRangeValue(
        start: start,
        end: DateTime.utc(2026, 12, 2, 10),
      );
      expect(
        aggregate(RollupAggregation.countUnique, [
          first,
          second,
          FormulaDateRangeValue(start: first.start, end: first.end),
        ]),
        2,
      );
    });

    test('list elements are structural rather than separator joined', () {
      expect(
        aggregate(RollupAggregation.countUnique, [
          ['a، b'],
          ['a', 'b'],
          ['a', 'b'],
          [
            ['a'],
            ['b'],
          ],
        ]),
        3,
      );
    });

    test('non-unique aggregates preserve existing empty and zero behavior', () {
      expect(
        aggregate(RollupAggregation.countValues, [null, '', 0, false]),
        2,
      );
      expect(aggregate(RollupAggregation.sum, [null, 0, 5]), 5);
    });
  });
}
