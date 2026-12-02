import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/field/filter_entities.dart';
import 'package:appflowy/plugins/database/application/field/sort_entities.dart';
import 'package:appflowy/plugins/database/application/formula/formula_dependency_plan.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';

/// Applies computed Formula/Rollup filters and sorts to rows already selected
/// by the native query. The caller supplies its native result as candidates;
/// this service reads a complete raw snapshot so formulas never see rows
/// truncated by the view's active query.
class ComputedQueryService {
  static Future<ComputedQueryResult> apply({
    required DatabaseController databaseController,
    required RawDatabaseRowsPB snapshot,
    required List<RowMetaPB> candidateRows,
    required List<DatabaseFilter> filters,
    required List<DatabaseSort> sorts,
  }) async {
    final controller = databaseController;
    final fields = <String, FieldInfo>{
      for (final field in controller.fieldController.fieldInfos) field.id: field,
    };
    bool isComputed(String id) => controller.isComputedField(id);

    final computedFilters = filters
        .where((filter) => isComputed(filter.fieldId))
        .toList(growable: false);
    final computedSorts = sorts
        .where((sort) => isComputed(sort.fieldId))
        .toList(growable: false);
    final requested = <String>{
      ...computedFilters.map((filter) => filter.fieldId),
      ...computedSorts.map((sort) => sort.fieldId),
    };
    if (requested.isEmpty) {
      return ComputedQueryResult(
        revision: snapshot.revision,
        rows: List.unmodifiable(candidateRows),
      );
    }

    final formulaPlans = <String, FormulaDependencyPlan>{};
    final requiredFields = <String>{};
    final relatedTargetsByField = <String, Set<String>>{};
    for (final fieldId in requested) {
      if (fields[fieldId] == null || !controller.isComputedField(fieldId)) {
        throw StateError('Cannot query computed field $fieldId in this view');
      }
      final expression = controller.formulaForField(fieldId);
      if (expression != null) {
        final plan = FormulaDependencyPlan.forController(
          controller: controller,
          rootId: fieldId,
          expression: expression,
        );
        formulaPlans[fieldId] = plan;
        requiredFields.addAll(plan.leafIds);
        for (final entry in plan.relatedReferences.entries) {
          relatedTargetsByField
              .putIfAbsent(entry.key, () => <String>{})
              .addAll(entry.value);
        }
      } else {
        final rollup = controller.rollupForField(fieldId);
        if (rollup == null) {
          throw StateError('Computed field $fieldId has no definition');
        }
        requiredFields.add(rollup.relationFieldId);
        relatedTargetsByField
            .putIfAbsent(rollup.relationFieldId, () => <String>{})
            .add(rollup.targetFieldId);
      }
    }

    final rawRows = <String, Map<String, CellPB>>{
      for (final row in snapshot.rows)
        row.id: {for (final cell in row.cells) cell.fieldId: cell},
    };

    // Load each relation target set once for the whole candidate result. Doing
    // this per row turns a filter over a few hundred rows into thousands of
    // repeated field and cell requests.
    final relatedPagesByField = <String, Map<String, FormulaPageReference>>{};
    for (final entry in relatedTargetsByField.entries) {
      final relationField = fields[entry.key];
      if (relationField?.fieldType != FieldType.Relation) {
        throw StateError('Relation field ${entry.key} is missing');
      }
      final relatedIds = <String>{};
      for (final row in candidateRows) {
        final cell = rawRows[row.id]?[entry.key];
        if (cell == null) continue;
        relatedIds.addAll(_relationIds(RollupFieldService.parseCellValue(
          relationField!.fieldType,
          cell.data,
        )));
      }
      relatedPagesByField[entry.key] = await RollupFieldService.loadRelatedPages(
        databaseController: controller,
        relationFieldId: entry.key,
        targetFieldIds: entry.value,
        relatedRowIds: relatedIds.toList(growable: false),
      );
    }

    final valuesByRow = <String, Map<String, Object?>>{};
    for (final row in candidateRows) {
      final rawCells = rawRows[row.id];
      if (rawCells == null) {
        throw StateError('Raw snapshot ${snapshot.revision} is missing ${row.id}');
      }
      final values = <String, Object?>{};
      for (final entry in rawCells.entries) {
        if (!requiredFields.contains(entry.key)) continue;
        final field = fields[entry.key];
        if (field == null) continue;
        values[entry.key] = RollupFieldService.parseCellValue(
          field.fieldType,
          entry.value.data,
        );
      }
      for (final fieldId in requested) {
        values[fieldId] = await _computedValue(
          controller: controller,
          fieldId: fieldId,
          rowId: row.id,
          values: values,
          formulaPlan: formulaPlans[fieldId],
          relatedPagesByField: relatedPagesByField,
        );
      }
      valuesByRow[row.id] = values;
    }

    final filteredRows = candidateRows.where((row) {
      final values = valuesByRow[row.id]!;
      return computedFilters.every((filter) {
        if (filter is! TextFilter) {
          throw StateError('Unsupported computed filter ${filter.runtimeType}');
        }
        return _matchesTextFilter(values[filter.fieldId], filter);
      });
    }).toList(growable: false);

    final stablePosition = <String, int>{
      for (var index = 0; index < filteredRows.length; index++)
        filteredRows[index].id: index,
    };
    final orderedRows = List<RowMetaPB>.of(filteredRows)
      ..sort((left, right) {
        for (final sort in computedSorts) {
          final comparison = _compareValues(
            valuesByRow[left.id]![sort.fieldId],
            valuesByRow[right.id]![sort.fieldId],
          );
          if (comparison != 0) {
            return sort.condition == SortConditionPB.Ascending
                ? comparison
                : -comparison;
          }
        }
        return stablePosition[left.id]!.compareTo(stablePosition[right.id]!);
      });

    return ComputedQueryResult(
      revision: snapshot.revision,
      rows: List.unmodifiable(orderedRows),
    );
  }

  static Future<Object?> _computedValue({
    required DatabaseController controller,
    required String fieldId,
    required String rowId,
    required Map<String, Object?> values,
    FormulaDependencyPlan? formulaPlan,
    required Map<String, Map<String, FormulaPageReference>>
        relatedPagesByField,
  }) async {
    if (formulaPlan != null) {
      final relatedPages = <String, List<FormulaPageReference>>{};
      for (final entry in formulaPlan.relatedReferences.entries) {
        final relatedIds = _relationIds(values[entry.key]);
        final loaded = relatedPagesByField[entry.key] ?? const {};
        relatedPages[entry.key] = [
          for (final id in relatedIds)
            if (loaded[id] case final page?) page,
        ];
      }
      return formulaPlan.evaluate(
        rowId: rowId,
        values: values,
        relatedPages: relatedPages,
      );
    }

    final rollup = controller.rollupForField(fieldId);
    if (rollup == null) {
      throw StateError('Computed field $fieldId no longer has a definition');
    }
    final relatedIds = _relationIds(values[rollup.relationFieldId]);
    final valuesForAggregation = [
      for (final id in relatedIds)
        if (relatedPagesByField[rollup.relationFieldId]?[id] case final page?)
          page.property(rollup.targetFieldId),
    ];
    return RollupFieldService.aggregate(
      aggregation: rollup.aggregation,
      values: valuesForAggregation,
      totalRelatedRows: relatedIds.length,
      typed: true,
    );
  }

  static List<String> _relationIds(Object? value) {
    if (value is! Iterable) return const [];
    return value.whereType<String>().toList(growable: false);
  }

  static bool _matchesTextFilter(Object? value, TextFilter filter) {
    final text = FormulaExpressionEvaluator.formulaText(value).toLowerCase();
    final content = filter.content.toLowerCase();
    if (content.isEmpty &&
        const {
          TextFilterConditionPB.TextIs,
          TextFilterConditionPB.TextIsNot,
          TextFilterConditionPB.TextContains,
          TextFilterConditionPB.TextDoesNotContain,
          TextFilterConditionPB.TextStartsWith,
          TextFilterConditionPB.TextEndsWith,
        }.contains(filter.condition)) {
      return true;
    }
    return switch (filter.condition) {
      TextFilterConditionPB.TextContains => text.contains(content),
      TextFilterConditionPB.TextDoesNotContain =>
        !text.contains(content),
      TextFilterConditionPB.TextStartsWith => text.startsWith(content),
      TextFilterConditionPB.TextEndsWith => text.endsWith(content),
      TextFilterConditionPB.TextIs => text == content,
      TextFilterConditionPB.TextIsNot => text != content,
      TextFilterConditionPB.TextIsEmpty => text.isEmpty,
      TextFilterConditionPB.TextIsNotEmpty => text.isNotEmpty,
      _ => throw StateError('Unsupported computed text condition'),
    };
  }

  static int _compareValues(Object? left, Object? right) {
    if (identical(left, right)) return 0;
    if (left == null) return -1;
    if (right == null) return 1;
    if (left is num && right is num) return left.compareTo(right);
    final leftDate = switch (left) {
      DateTime value => value,
      FormulaDateRangeValue value => value.start,
      _ => null,
    };
    final rightDate = switch (right) {
      DateTime value => value,
      FormulaDateRangeValue value => value.start,
      _ => null,
    };
    if (leftDate != null && rightDate != null) {
      return leftDate.compareTo(rightDate);
    }
    if (left is bool && right is bool) return left == right ? 0 : (left ? 1 : -1);
    return FormulaExpressionEvaluator.displayValue(left).compareTo(
      FormulaExpressionEvaluator.displayValue(right),
    );
  }
}

class ComputedQueryResult {
  const ComputedQueryResult({required this.revision, required this.rows});

  final String revision;
  final List<RowMetaPB> rows;
}
