import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:easy_localization/easy_localization.dart';

/// Builds a bounded same-row formula dependency graph using stable field IDs.
/// The existing evaluator is shared by every node; nothing is written to cells.
class FormulaDependencyPlan {
  FormulaDependencyPlan._({
    required this.rootId,
    required this.expressions,
    required this.rollups,
    required this.leafIds,
    required this.relatedReferences,
    required this.relatedByFormula,
    required this.timeDependent,
  });

  final String rootId;
  final Map<String, String> expressions;
  final Map<String, RollupDefinition> rollups;
  final Set<String> leafIds;
  final Map<String, Set<String>> relatedReferences;
  final Map<String, Set<String>> relatedByFormula;
  final bool timeDependent;
  static const _evaluator = FormulaExpressionEvaluator();

  factory FormulaDependencyPlan.forController({
    required DatabaseController controller,
    required String rootId,
    required String expression,
    String? Function(String)? formulaForField,
    RollupDefinition? Function(String)? rollupForField,
  }) {
    return FormulaDependencyPlan.build(
      rootId: rootId,
      expression: expression,
      formulaForField: formulaForField ?? controller.formulaForField,
      rollupForField: rollupForField ?? controller.rollupForField,
      fieldType: (id) => controller.fieldController.getField(id)?.fieldType,
    );
  }

  factory FormulaDependencyPlan.build({
    required String rootId,
    required String expression,
    required String? Function(String) formulaForField,
    required RollupDefinition? Function(String) rollupForField,
    required FieldType? Function(String) fieldType,
  }) {
    final active = <String>{};
    final expressions = <String, String>{};
    final rollups = <String, RollupDefinition>{};
    final leaves = <String>{};
    final related = <String, Set<String>>{};
    final relatedByFormula = <String, Set<String>>{};
    var timeDependent = false;

    Never fail(String key) => throw FormatException('databaseFormulaGraph.$key'.tr());

    void visit(String id, String source, int depth) {
      if (active.contains(id)) fail('cycle');
      if (expressions.containsKey(id)) return;
      if (depth > 32 || expressions.length + rollups.length >= 256) fail('limit');
      active.add(id);
      // Mark the current expression before walking children, but check active
      // before consulting the visited map so a back edge cannot be hidden.
      expressions[id] = source;
      timeDependent |= _evaluator.isTimeDependent(source);
      final references = _evaluator.relatedPropertyReferencesByRelation(source);
      for (final entry in references.entries) {
        if (fieldType(entry.key) != FieldType.Relation) continue;
        related.putIfAbsent(entry.key, () => <String>{}).addAll(entry.value);
        relatedByFormula.putIfAbsent(id, () => <String>{}).add(entry.key);
      }
      for (final dependency in _evaluator.referencedFieldIds(source)) {
        if (active.contains(dependency)) fail('cycle');
        if (fieldType(dependency) == null) fail('missingField');
        final rollup = rollupForField(dependency);
        if (rollup != null) {
          if (rollups.containsKey(dependency)) continue;
          if (expressions.length + rollups.length >= 256) fail('limit');
          final relationId = rollup.relationFieldId;
          if (fieldType(relationId) != FieldType.Relation ||
              formulaForField(relationId) != null ||
              rollupForField(relationId) != null ||
              rollup.targetFieldId.isEmpty) {
            fail('invalidRollup');
          }
          rollups[dependency] = rollup;
          leaves.add(relationId);
          if (leaves.length > 256) fail('limit');
          related.putIfAbsent(relationId, () => <String>{})
              .add(rollup.targetFieldId);
          continue;
        }
        final definition = dependency == rootId
            ? expression
            : formulaForField(dependency);
        if (definition != null) {
          visit(dependency, definition, depth + 1);
        } else {
          leaves.add(dependency);
          if (leaves.length > 256) fail('limit');
          // Relation is a list of pages in Formula 2.0, not a list of IDs.
          // Reuse the existing permission-aware reader even for first()/id()
          // and expressions that do not access a related property.
          if (fieldType(dependency) == FieldType.Relation) {
            related.putIfAbsent(dependency, () => <String>{});
            relatedByFormula.putIfAbsent(id, () => <String>{}).add(dependency);
          }
        }
      }
      active.remove(id);
    }

    visit(rootId, expression, 0);
    return FormulaDependencyPlan._(
      rootId: rootId,
      expressions: expressions,
      rollups: rollups,
      leafIds: leaves,
      relatedReferences: related,
      relatedByFormula: relatedByFormula,
      timeDependent: timeDependent,
    );
  }

  Object? evaluate({
    required String rowId,
    required Map<String, Object?> values,
    required Map<String, List<FormulaPageReference>> relatedPages,
  }) {
    final memo = <String, Object?>{};
    final active = <String>{};
    Object? resolve(String id) {
      if (memo.containsKey(id)) return memo[id];
      if (!active.add(id)) {
        throw FormatException('databaseFormulaGraph.cycle'.tr());
      }
      final rollup = rollups[id];
      if (rollup != null) {
        final pages = relatedPages[rollup.relationFieldId];
        if (pages == null) {
          throw FormatException('databaseFormulaGraph.invalidRollup'.tr());
        }
        final result = RollupFieldService.aggregate(
          aggregation: rollup.aggregation,
          values: pages.map((page) => page.property(rollup.targetFieldId)).toList(),
          totalRelatedRows: pages.length,
          typed: true,
        );
        active.remove(id);
        memo[id] = result;
        return result;
      }
      final expression = expressions[id];
      if (expression == null) {
        throw FormatException('databaseFormulaGraph.missingField'.tr());
      }
      final result = _evaluator.evaluate(
        expression,
        pageId: rowId,
        propertyValue: (dependency) {
          if (expressions.containsKey(dependency) || rollups.containsKey(dependency)) {
            return resolve(dependency);
          }
          if (!leafIds.contains(dependency)) {
            throw FormatException('databaseFormulaGraph.missingField'.tr());
          }
          if (relatedByFormula[id]?.contains(dependency) ?? false) {
            return relatedPages[dependency] ?? const <FormulaPageReference>[];
          }
          return values[dependency];
        },
      );
      active.remove(id);
      memo[id] = result;
      return result;
    }

    return resolve(rootId);
  }
}
