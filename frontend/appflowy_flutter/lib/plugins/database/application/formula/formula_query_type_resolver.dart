import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';

/// Resolves only scalar types that the local Grid query engine can compare.
/// Cycles, missing fields, and unsupported formulas deliberately fail closed.
class FormulaQueryTypeResolver {
  const FormulaQueryTypeResolver({
    required this.formulaForField,
    required this.rollupForField,
    required this.fieldType,
  });

  final String? Function(String fieldId) formulaForField;
  final RollupDefinition? Function(String fieldId) rollupForField;
  final FieldType? Function(String fieldId) fieldType;

  static const _evaluator = FormulaExpressionEvaluator();

  FieldType? resolve(String fieldId) {
    final type = _resolve(fieldId, <String>{});
    return switch (type) {
      FormulaExpressionType.number => FieldType.Number,
      FormulaExpressionType.date => FieldType.DateTime,
      _ => null,
    };
  }

  FormulaExpressionType? _resolve(
    String fieldId,
    Set<String> resolving,
  ) {
    if (!resolving.add(fieldId)) return null;
    try {
      final rollup = rollupForField(fieldId);
      if (rollup != null) {
        return switch (rollup.aggregation.resultKind) {
          RollupResultKind.number ||
          RollupResultKind.percentage =>
            FormulaExpressionType.number,
          RollupResultKind.date => FormulaExpressionType.date,
          _ => FormulaExpressionType.other,
        };
      }

      final expression = formulaForField(fieldId);
      if (expression != null) {
        return _evaluator.inferType(
          expression,
          propertyType: (dependencyId) => _resolve(dependencyId, resolving),
        );
      }

      return switch (fieldType(fieldId)) {
        FieldType.Number => FormulaExpressionType.number,
        FieldType.DateTime ||
        FieldType.CreatedTime ||
        FieldType.LastEditedTime =>
          FormulaExpressionType.date,
        FieldType.RichText => FormulaExpressionType.text,
        FieldType.Checkbox => FormulaExpressionType.boolean,
        null => null,
        _ => FormulaExpressionType.other,
      };
    } finally {
      resolving.remove(fieldId);
    }
  }
}
