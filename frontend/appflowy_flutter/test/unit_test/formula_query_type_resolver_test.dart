import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/formula/formula_query_type_resolver.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('Formula query type inference', () {
    const evaluator = FormulaExpressionEvaluator();

    FormulaExpressionType? infer(String expression) => evaluator.inferType(
          expression,
          propertyType: (id) => switch (id) {
            'amount' => FormulaExpressionType.number,
            'due' => FormulaExpressionType.date,
            'title' => FormulaExpressionType.text,
            _ => null,
          },
        );

    test('recognizes arithmetic and Persian numeric literals', () {
      expect(infer('prop("amount") * 2 + ۱٫۵'), FormulaExpressionType.number);
      expect(
        infer('dateBetween(prop("due"), today(), "days")'),
        FormulaExpressionType.number,
      );
      expect(infer('prop("title") + " " + "متن"'), FormulaExpressionType.text);
      expect(infer('"?"'), FormulaExpressionType.text);
    });

    test('recognizes dates and ranges supported by date filters', () {
      expect(
        infer('dateAdd(prop("due"), 2, "days")'),
        FormulaExpressionType.date,
      );
      expect(
        infer('dateStart(dateRange(today(), now()))'),
        FormulaExpressionType.date,
      );
      expect(infer('if(true, prop("due"), null)'), FormulaExpressionType.date);
      expect(
        infer('ifs(true, 1, false, 2, null)'),
        FormulaExpressionType.number,
      );
    });

    test('rejects ambiguous or unsupported scalar types', () {
      expect(infer('if(true, prop("amount"), "unknown")'), isNull);
      expect(infer('map([1, 2], current.prop("amount"))'), isNull);
      expect(infer('prop("missing") + 1'), isNull);
      expect(infer('prop("amount") +'), isNull);
    });

    test('resolves formula dependencies and fails closed on cycles', () {
      final formulas = <String, String>{
        'double': 'prop("amount") * 2',
        'total': 'prop("double") + 1',
        'dueTomorrow': 'dateAdd(prop("due"), 1, "days")',
        'mixed': 'if(true, prop("amount"), "text")',
        'cycleA': 'prop("cycleB") + 1',
        'cycleB': 'prop("cycleA") + 1',
      };
      final physicalTypes = <String, FieldType>{
        'amount': FieldType.Number,
        'due': FieldType.DateTime,
        'title': FieldType.RichText,
      };
      final rollups = <String, RollupDefinition>{
        'completion': const RollupDefinition(
          relationFieldId: 'relation',
          targetFieldId: 'done',
          aggregation: RollupAggregation.percentNotEmpty,
        ),
        'latest': const RollupDefinition(
          relationFieldId: 'relation',
          targetFieldId: 'due',
          aggregation: RollupAggregation.latestDate,
        ),
      };
      final resolver = FormulaQueryTypeResolver(
        formulaForField: (id) => formulas[id],
        rollupForField: (id) => rollups[id],
        fieldType: (id) => physicalTypes[id],
      );

      expect(resolver.resolve('total'), FieldType.Number);
      expect(resolver.resolve('dueTomorrow'), FieldType.DateTime);
      expect(resolver.resolve('completion'), FieldType.Number);
      expect(resolver.resolve('latest'), FieldType.DateTime);
      expect(resolver.resolve('mixed'), isNull);
      expect(resolver.resolve('cycleA'), isNull);
      expect(resolver.resolve('title'), isNull);
    });
  });
}
