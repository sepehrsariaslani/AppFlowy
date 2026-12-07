import 'package:appflowy/plugins/database/application/field/filter_entities.dart';
import 'package:appflowy/plugins/database/application/field/sort_entities.dart';
import 'package:appflowy/plugins/database/application/formula/computed_query_service.dart';
import 'package:appflowy/plugins/database/application/formula/formula_dependency_plan.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final filter = NumberFilter(
    filterId: 'filter',
    fieldId: 'total',
    fieldType: FieldType.Number,
    condition: NumberFilterConditionPB.GreaterThanOrEqualTo,
    content: '۵۰',
  );
  const sort = DatabaseSort(
    sortId: 'sort',
    fieldId: 'total',
    condition: SortConditionPB.Descending,
  );

  group('production computed query projection', () {
    test('2000 raw rows retain native candidates and stable typed ordering', () {
      final raw = RawDatabaseRowsPB(
        revision: 'r1',
        rows: [
          for (var i = 0; i < 2000; i++) RawRowPB(id: 'row$i'),
        ],
      );
      // Native filtering already excluded odd IDs. Computed queries must
      // never introduce them again, even if they have calculated values.
      final candidates = [
        for (var i = 0; i < 2000; i += 2) RowMetaPB(id: 'row$i'),
      ];
      final indexed = ComputedQueryService.indexRawRows(raw, candidates);
      expect(indexed.length, 2000);
      final plan = FormulaDependencyPlan.build(
        rootId: 'total',
        expression: 'prop("quantity") * 2',
        formulaForField: (_) => null,
        rollupForField: (_) => null,
        fieldType: (id) => id == 'quantity' ? FieldType.Number : null,
      );
      final values = <String, Map<String, Object?>>{
        for (var i = 0; i < 2000; i++)
          'row$i': {
            'total': plan.evaluate(
              rowId: 'row$i',
              values: {'quantity': i % 100},
              relatedPages: const {},
            ),
            'group': RollupFieldService.aggregate(
              aggregation: RollupAggregation.countAll,
              values: List<Object?>.filled(i % 4, null),
              totalRelatedRows: i % 4,
              typed: true,
            ),
          },
      };
      final result = ComputedQueryService.projectRows(
        revision: raw.revision,
        candidateRows: candidates,
        valuesByRow: values,
        filters: [filter],
        sorts: [sort],
      );
      expect(result.revision, 'r1');
      expect(result.rows.length, 740);
      final ids = result.rows.map((row) => row.id).toList();
      expect(ids.take(3), ['row98', 'row198', 'row298']);
      expect(ids.every((id) => int.parse(id.substring(3)).isEven), isTrue);
      for (var i = 1; i < ids.length; i++) {
        final previous = values[ids[i - 1]]!['total'] as num;
        final current = values[ids[i]]!['total'] as num;
        expect(previous, greaterThanOrEqualTo(current));
      }

      final grouped = ComputedQueryService.projectRows(
        revision: raw.revision,
        candidateRows: candidates,
        valuesByRow: values,
        filters: [filter],
        sorts: [sort],
        groupByFieldId: 'group',
      );
      expect(grouped.groups.length, 2);
      expect(grouped.groups.expand((group) => group.rows).length, 740);
      expect(grouped.rows.map((row) => row.id).toSet(), ids.toSet());
      expect(grouped.groups.every((group) => !group.isEmpty), isTrue);
    });

    test('source revalidation rejects changed revision or row membership', () {
      RawDatabaseRowsPB raw(String revision, List<String> ids) => RawDatabaseRowsPB(
        revision: revision,
        rows: ids.map((id) => RawRowPB(id: id)).toList(),
      );
      final before = raw('r1', ['a', 'b']);
      ComputedQueryService.requireSameRawSnapshot(before, raw('r1', ['a', 'b']));
      for (final changed in [
        raw('r2', ['a', 'b']),
        raw('', ['a', 'b']),
        raw('r1', ['a']),
        raw('r1', ['b', 'a']),
      ]) {
        expect(() => ComputedQueryService.requireSameRawSnapshot(before, changed),
            throwsFormatException,);
      }
    });

    test('missing computed key is an error, explicitly null is empty', () {
      final rows = [RowMetaPB(id: 'a')];
      final emptyFilter = NumberFilter(
        filterId: 'f',
        fieldId: 'total',
        fieldType: FieldType.Number,
        condition: NumberFilterConditionPB.NumberIsEmpty,
        content: '',
      );
      ComputedQueryResult project(Map<String, Map<String, Object?>> values) =>
          ComputedQueryService.projectRows(
            revision: 'r',
            candidateRows: rows,
            valuesByRow: values,
            filters: [emptyFilter],
            sorts: const [],
          );
      expect(() => project({}), throwsStateError);
      expect(() => project({'a': {}}), throwsStateError);
      expect(project({'a': {'total': null}}).rows.single.id, 'a');
    });

    test(
        'percentage Rollup filters and groups use the displayed percent scale',
        () {
      final rows = [
        RowMetaPB(id: 'half'),
        RowMetaPB(id: 'three-quarters'),
        RowMetaPB(id: 'empty'),
      ];
      final values = <String, Map<String, Object?>>{
        'half': {'completion': 0.5},
        'three-quarters': {'completion': 0.75},
        'empty': {'completion': null},
      };
      final percentageFilter = NumberFilter(
        filterId: 'percent',
        fieldId: 'completion',
        fieldType: FieldType.Number,
        condition: NumberFilterConditionPB.GreaterThanOrEqualTo,
        content: '۵۰',
      );

      final result = ComputedQueryService.projectRows(
        revision: 'r',
        candidateRows: rows,
        valuesByRow: values,
        filters: [percentageFilter],
        sorts: const [],
        groupByFieldId: 'completion',
        percentageFieldIds: const {'completion'},
      );

      expect(result.rows.map((row) => row.id), ['half', 'three-quarters']);
      expect(result.groups.map((group) => group.name), ['50%', '75%']);
      expect(result.groups.expand((group) => group.rows).length, 2);
    });

    test('date filters select the correct endpoint of a Formula date range', () {
      final rows = [
        RowMetaPB(id: 'range'),
        RowMetaPB(id: 'open-range'),
        RowMetaPB(id: 'single-date'),
      ];
      final values = <String, Map<String, Object?>>{
        'range': {
          'schedule': FormulaDateRangeValue(
            start: DateTime(2026, 1, 2),
            end: DateTime(2026, 1, 8),
          ),
        },
        'open-range': {
          'schedule': FormulaDateRangeValue(start: DateTime(2026, 1, 2)),
        },
        'single-date': {'schedule': DateTime(2026, 1, 2)},
      };

      ComputedQueryResult project(DateFilterConditionPB condition) =>
          ComputedQueryService.projectRows(
            revision: 'r',
            candidateRows: rows,
            valuesByRow: values,
            filters: [
              DateTimeFilter(
                filterId: 'date',
                fieldId: 'schedule',
                fieldType: FieldType.DateTime,
                condition: condition,
                timestamp: DateTime(2026, 1, 8),
              ),
            ],
            sorts: const [],
          );

      expect(
        project(DateFilterConditionPB.DateEndsOn).rows.map((row) => row.id),
        ['range'],
      );
      expect(
        project(DateFilterConditionPB.DateEndIsEmpty)
            .rows
            .map((row) => row.id),
        ['open-range'],
      );
      expect(
        project(DateFilterConditionPB.DateEndIsNotEmpty)
            .rows
            .map((row) => row.id),
        ['range', 'single-date'],
      );
    });

    test('a missing sort or group value fails before filtering', () {
      final rows = [RowMetaPB(id: 'a')];
      final values = <String, Map<String, Object?>>{
        'a': {'total': 1},
      };
      expect(() => ComputedQueryService.projectRows(
        revision: 'r',
        candidateRows: rows,
        valuesByRow: values,
        filters: [filter],
        sorts: const [DatabaseSort(
          sortId: 's',
          fieldId: 'missing',
          condition: SortConditionPB.Ascending,
        ),],
      ), throwsStateError,);
      expect(() => ComputedQueryService.projectRows(
        revision: 'r',
        candidateRows: rows,
        valuesByRow: values,
        filters: [filter],
        sorts: const [],
        groupByFieldId: 'missing',
      ), throwsStateError,);
    });

    test('duplicate native candidates are rejected before reading relations', () {
      final raw = RawDatabaseRowsPB(
        revision: 'r',
        rows: [RawRowPB(id: 'a')],
      );
      expect(() => ComputedQueryService.indexRawRows(
        raw, [RowMetaPB(id: 'a'), RowMetaPB(id: 'a')],
      ), throwsStateError,);
      expect(() => ComputedQueryService.indexRawRows(
        raw, [RowMetaPB(id: 'missing')],
      ), throwsStateError,);
    });

    test('malformed raw row and cell identities fail rather than overwrite', () {
      final duplicateRows = RawDatabaseRowsPB(
        revision: 'r',
        rows: [RawRowPB(id: 'a'), RawRowPB(id: 'a')],
      );
      expect(() => ComputedQueryService.indexRawRows(
        duplicateRows, [RowMetaPB(id: 'a')],
      ), throwsStateError,);
      final duplicateCells = RawDatabaseRowsPB(
        revision: 'r',
        rows: [RawRowPB(id: 'a', cells: [
          CellPB(fieldId: 'p', rowId: 'a', fieldType: FieldType.Number),
          CellPB(fieldId: 'p', rowId: 'a', fieldType: FieldType.Number),
        ],),],
      );
      expect(() => ComputedQueryService.indexRawRows(
        duplicateCells, [RowMetaPB(id: 'a')],
      ), throwsStateError,);
      final wrongCell = RawDatabaseRowsPB(
        revision: 'r',
        rows: [RawRowPB(id: 'a', cells: [
          CellPB(fieldId: 'p', rowId: 'b', fieldType: FieldType.Number),
        ],),],
      );
      expect(() => ComputedQueryService.indexRawRows(
        wrongCell, [RowMetaPB(id: 'a')],
      ), throwsStateError,);
    });
  });
}
