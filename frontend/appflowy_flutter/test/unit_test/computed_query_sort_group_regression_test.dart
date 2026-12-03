import 'package:appflowy/plugins/database/application/field/sort_entities.dart';
import 'package:appflowy/plugins/database/application/formula/computed_query_service.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('grouping keeps distinct large integers and merges equivalent numbers',
      () {
    final values = <String, Map<String, Object?>>{
      'large-a': {'formula': 9007199254740992},
      'large-b': {'formula': 9007199254740993},
      'whole': {'formula': 2},
      'decimal': {'formula': 2.0},
    };
    final result = ComputedQueryService.projectRows(
      revision: 'r',
      candidateRows: [for (final id in values.keys) RowMetaPB(id: id)],
      valuesByRow: values,
      filters: const [],
      sorts: const [],
      groupByFieldId: 'formula',
    );
    expect(result.groups, hasLength(3));
    expect(
      result.groups.singleWhere((group) => group.rows.first.id == 'whole').id,
      'formula:cbe2c58c40d4e35a',
    );
    expect(
      result.groups.singleWhere((group) => group.rows.first.id == 'large-a').id,
      'formula:6b1970e35f31b1f1',
    );
    expect(
      result.groups.map((group) => group.rows.map((row) => row.id).toSet()),
      containsAll([
        {'large-a'},
        {'large-b'},
        {'whole', 'decimal'},
      ]),
    );
  });

  test('mixed Formula results sort and group independently of input order', () {
    const evaluator = FormulaExpressionEvaluator();
    const expression =
        'if(prop("kind") == 0, 2, if(prop("kind") == 1, 10, "11"))';
    final values = <String, Map<String, Object?>>{
      for (final (id, kind) in [('two', 0), ('ten', 1), ('text', 2)])
        id: {
          'formula': evaluator.evaluate(
            expression,
            propertyValue: (fieldId) => fieldId == 'kind' ? kind : null,
          ),
        },
    };
    expect(values['two']!['formula'], 2);
    expect(values['ten']!['formula'], 10);
    expect(values['text']!['formula'], '11');

    final permutations = [
      ['two', 'ten', 'text'],
      ['two', 'text', 'ten'],
      ['ten', 'two', 'text'],
      ['ten', 'text', 'two'],
      ['text', 'two', 'ten'],
      ['text', 'ten', 'two'],
    ];
    for (final ids in permutations) {
      for (final condition in [
        SortConditionPB.Ascending,
        SortConditionPB.Descending,
      ]) {
        final result = ComputedQueryService.projectRows(
          revision: 'r',
          candidateRows: [for (final id in ids) RowMetaPB(id: id)],
          valuesByRow: values,
          filters: const [],
          sorts: [
            DatabaseSort(
              sortId: 'sort',
              fieldId: 'formula',
              condition: condition,
            ),
          ],
          groupByFieldId: 'formula',
        );
        final expected = condition == SortConditionPB.Ascending
            ? ['two', 'ten', 'text']
            : ['text', 'ten', 'two'];
        expect(result.rows.map((row) => row.id), expected, reason: '$ids');
        expect(
          result.groups.map((group) => group.rows.single.id),
          expected,
          reason: '$ids',
        );
      }
    }
  });

  test('mixed types retain numeric, date, boolean, empty and tie ordering', () {
    final values = <String, Map<String, Object?>>{
      'text': {'formula': 'word'},
      'true': {'formula': true},
      'late': {
        'formula': FormulaDateRangeValue(start: DateTime.utc(2026)),
      },
      'empty': {'formula': null},
      'early': {'formula': DateTime.utc(2025)},
      'false': {'formula': false},
      'first-number': {'formula': 2},
      'second-number': {'formula': 2.0},
    };
    final rows = [for (final id in values.keys) RowMetaPB(id: id)];

    List<String> sorted(SortConditionPB condition) =>
        ComputedQueryService.projectRows(
          revision: 'r',
          candidateRows: rows,
          valuesByRow: values,
          filters: const [],
          sorts: [
            DatabaseSort(
              sortId: 'sort',
              fieldId: 'formula',
              condition: condition,
            ),
          ],
        ).rows.map((row) => row.id).toList();

    expect(sorted(SortConditionPB.Ascending), [
      'empty',
      'first-number',
      'second-number',
      'early',
      'late',
      'false',
      'true',
      'text',
    ]);
    expect(sorted(SortConditionPB.Descending), [
      'text',
      'true',
      'false',
      'late',
      'early',
      'first-number',
      'second-number',
      'empty',
    ]);
  });
}
