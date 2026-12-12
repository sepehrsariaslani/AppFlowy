import 'dart:convert';

import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/field/filter_entities.dart';
import 'package:appflowy/plugins/database/application/field/sort_entities.dart';
import 'package:appflowy/plugins/database/application/formula/formula_dependency_plan.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/formula/related_data_watch.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:easy_localization/easy_localization.dart';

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
    String? groupByFieldId,
    RelatedDataWatch? relatedWatch,
    Future<RawDatabaseRowsPB> Function()? readCurrentSourceSnapshot,
  }) async {
    final controller = databaseController;
    final fields = <String, FieldInfo>{
      for (final field in controller.fieldController.fieldInfos) field.id: field,
    };
    bool isComputed(String id) => controller.isComputedField(id);

    if (filters.any(
      (filter) => !controller.supportsComputedFilter(filter),
    )) {
      throw StateError('Computed filter metadata is stale or incompatible');
    }
    if (sorts.any((sort) => !isComputed(sort.fieldId))) {
      throw StateError('Computed sort metadata is stale or incompatible');
    }

    final computedFilters = filters;
    final computedSorts = sorts;
    final requested = <String>{
      ...computedFilters.map((filter) => filter.fieldId),
      ...computedSorts.map((sort) => sort.fieldId),
      if (groupByFieldId != null) groupByFieldId,
    };
    if (requested.isEmpty) {
      return ComputedQueryResult(
        revision: snapshot.revision,
        rows: List.unmodifiable(candidateRows),
        groups: const [],
      );
    }

    final formulaPlans = <String, FormulaDependencyPlan>{};
    final rollupPlans = <String, RollupDefinition>{};
    final requiredFields = <String>{};
    final relatedTargetsByField = <String, Set<String>>{};
    final rollupsByRelation = <String, List<RollupDefinition>>{};
    void addRollup(RollupDefinition rollup) {
      rollupsByRelation.putIfAbsent(rollup.relationFieldId, () => []).add(rollup);
    }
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
        for (final rollup in plan.rollups.values) {
          addRollup(rollup);
        }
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
        rollupPlans[fieldId] = rollup;
        addRollup(rollup);
        requiredFields.add(rollup.relationFieldId);
        relatedTargetsByField
            .putIfAbsent(rollup.relationFieldId, () => <String>{})
            .add(rollup.targetFieldId);
      }
    }

    // A missing physical column is a schema error, not a null cell.
    for (final id in requiredFields) {
      if (!fields.containsKey(id)) {
        throw StateError('Required field $id is missing');
      }
    }
    final rawRows = indexRawRows(snapshot, candidateRows);
    relatedWatch?.watchFieldsAndCells(requiredFields, const []);
    _ensureCurrent(controller, relatedWatch);

    // Load each relation target set once for the whole candidate result. Doing
    // this per row turns a filter over a few hundred rows into thousands of
    // repeated field and cell requests.
    final relatedPagesByField = <String, Map<String, FormulaPageReference>>{};
    for (final entry in relatedTargetsByField.entries) {
      _ensureCurrent(controller, relatedWatch);
      final relationField = fields[entry.key];
      if (relationField?.fieldType != FieldType.Relation) {
        throw StateError('Relation field ${entry.key} is missing');
      }
      final relatedIds = <String>{};
      for (final row in candidateRows) {
        final rawCells = rawRows[row.id];
        if (rawCells == null) {
          throw StateError('Raw snapshot ${snapshot.revision} is missing ${row.id}');
        }
        final cell = rawCells[entry.key];
        if (cell == null) continue; // complete snapshot: absent cell is empty
        relatedIds.addAll(RollupFieldService.relationIds(
          RollupFieldService.checkedCellValue(cell, relationField!.field, row.id),
        ),);
      }
      relatedPagesByField[entry.key] = await RollupFieldService.loadRelatedPages(
        databaseController: controller,
        relationFieldId: entry.key,
        targetFieldIds: entry.value,
        relatedRowIds: relatedIds.toList(growable: false),
        rollups: rollupsByRelation[entry.key] ?? const [],
        watch: relatedWatch,
      );
    }

    final valuesByRow = <String, Map<String, Object?>>{};
    for (var index = 0; index < candidateRows.length; index++) {
      // Yield in bounded chunks so a notification can invalidate a long
      // local evaluation without one future per computed property.
      if (index % 128 == 0) {
        await Future<void>.delayed(Duration.zero);
        _ensureCurrent(controller, relatedWatch);
      }
      final row = candidateRows[index];
      final rawCells = rawRows[row.id];
      if (rawCells == null) {
        throw StateError('Raw snapshot ${snapshot.revision} is missing ${row.id}');
      }
      final values = <String, Object?>{
        // Only absent cells in a verified complete raw row are empty.
        for (final id in requiredFields)
          id: RollupFieldService.parseCellValue(fields[id]!.fieldType, const []),
      };
      for (final entry in rawCells.entries) {
        if (!requiredFields.contains(entry.key)) continue;
        final field = fields[entry.key];
        if (field == null) {
          throw StateError('Required field ${entry.key} is missing');
        }
        values[entry.key] = RollupFieldService.checkedCellValue(
          entry.value,
          field.field,
          row.id,
        );
      }
      for (final fieldId in requested) {
        values[fieldId] = _computedValue(
          rollup: rollupPlans[fieldId],
          fieldId: fieldId,
          rowId: row.id,
          values: values,
          formulaPlan: formulaPlans[fieldId],
          relatedPagesByField: relatedPagesByField,
        );
      }
      valuesByRow[row.id] = values;
    }

    if (relatedTargetsByField.isNotEmpty && readCurrentSourceSnapshot != null) {
      _ensureCurrent(controller, relatedWatch);
      requireSameRawSnapshot(snapshot, await readCurrentSourceSnapshot());
    }
    _ensureCurrent(controller, relatedWatch);
    return projectRows(
      revision: snapshot.revision,
      candidateRows: candidateRows,
      valuesByRow: valuesByRow,
      filters: computedFilters,
      sorts: computedSorts,
      groupByFieldId: groupByFieldId,
      percentageFieldIds: {
        for (final entry in rollupPlans.entries)
          if (entry.value.aggregation.resultKind ==
              RollupResultKind.percentage)
            entry.key,
      },
    );
  }

  /// Rust's raw snapshot revision includes ordered row identities and raw
  /// typed cell data. Compare it again after asynchronous Relation reads;
  /// an absent revision or changed membership must never publish a result.
  static void requireSameRawSnapshot(
    RawDatabaseRowsPB before,
    RawDatabaseRowsPB after,
  ) {
    if (before.revision.isEmpty ||
        before.revision != after.revision ||
        before.rows.length != after.rows.length) {
      throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
    }
    for (var i = 0; i < before.rows.length; i++) {
      if (before.rows[i].id != after.rows[i].id) {
        throw FormatException('databaseFormulaGraph.relatedSchemaChanged'.tr());
      }
    }
  }

  static void _ensureCurrent(
    DatabaseController controller,
    RelatedDataWatch? watch,
  ) {
    if (controller.isDisposed || (watch != null && !watch.canPublish)) {
      throw StateError('Computed query generation is no longer current');
    }
  }

  /// Validate identities and native candidate membership before any related
  /// lookups. Missing cells in a complete row are distinct from missing rows.
  static Map<String, Map<String, CellPB>> indexRawRows(
    RawDatabaseRowsPB snapshot,
    List<RowMetaPB> candidateRows,
  ) {
    final rawRows = <String, Map<String, CellPB>>{};
    for (final row in snapshot.rows) {
      if (row.id.isEmpty || rawRows.containsKey(row.id)) {
        throw StateError('Invalid raw row identity in snapshot ${snapshot.revision}');
      }
      final cells = <String, CellPB>{};
      for (final cell in row.cells) {
        if (cell.rowId != row.id || cell.fieldId.isEmpty ||
            cells.containsKey(cell.fieldId)) {
          throw StateError('Invalid raw cell identity in snapshot ${snapshot.revision}');
        }
        cells[cell.fieldId] = cell;
      }
      rawRows[row.id] = cells;
    }

    final seen = <String>{};
    for (final row in candidateRows) {
      if (row.id.isEmpty || !seen.add(row.id) || !rawRows.containsKey(row.id)) {
        throw StateError('Invalid native candidate ${row.id} in snapshot ${snapshot.revision}');
      }
    }
    return rawRows;
  }

  /// The final production query projection. Never interpret a missing
  /// computed value as null: null is a valid explicit result, missing is not.
  static ComputedQueryResult projectRows({
    required String revision,
    required List<RowMetaPB> candidateRows,
    required Map<String, Map<String, Object?>> valuesByRow,
    required List<DatabaseFilter> filters,
    required List<DatabaseSort> sorts,
    String? groupByFieldId,
    Set<String> percentageFieldIds = const {},
  }) {
    final requested = <String>{
      ...filters.map((filter) => filter.fieldId),
      ...sorts.map((sort) => sort.fieldId),
      if (groupByFieldId != null) groupByFieldId,
    };
    final seen = <String>{};
    for (final row in candidateRows) {
      final values = valuesByRow[row.id];
      if (row.id.isEmpty || !seen.add(row.id) ||
          values == null || !requested.every(values.containsKey)) {
        throw StateError('Incomplete computed result for candidate ${row.id}');
      }
    }

    final filteredRows = candidateRows.where((row) {
      final values = valuesByRow[row.id]!;
      return filters.every((filter) {
        return switch (filter) {
          TextFilter() => _matchesTextFilter(values[filter.fieldId], filter),
          NumberFilter() => _matchesNumberFilter(
            values[filter.fieldId],
            filter,
            percentage: percentageFieldIds.contains(filter.fieldId),
          ),
          DateTimeFilter() => _matchesDateFilter(values[filter.fieldId], filter),
          _ => throw StateError(
              'Unsupported computed filter ${filter.runtimeType}',
            ),
        };
      });
    }).toList(growable: false);

    final stablePosition = <String, int>{
      for (var index = 0; index < filteredRows.length; index++)
        filteredRows[index].id: index,
    };
    final orderedRows = List<RowMetaPB>.of(filteredRows)
      ..sort((left, right) {
        for (final sort in sorts) {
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

    final groups = groupByFieldId == null
        ? const <ComputedQueryGroup>[]
        : _groupRows(
            fieldId: groupByFieldId,
            rows: orderedRows,
            valuesByRow: valuesByRow,
            sorts: sorts,
            percentageFieldIds: percentageFieldIds,
          );
    final resultRows = groupByFieldId == null
        ? orderedRows
        : groups.expand((group) => group.rows).toList(growable: false);

    return ComputedQueryResult(
      revision: revision,
      rows: List.unmodifiable(resultRows),
      groups: List.unmodifiable(groups),
    );
  }

  static List<ComputedQueryGroup> _groupRows({
    required String fieldId,
    required List<RowMetaPB> rows,
    required Map<String, Map<String, Object?>> valuesByRow,
    required List<DatabaseSort> sorts,
    required Set<String> percentageFieldIds,
  }) {
    final valuesByKey = <String, Object?>{};
    final rowIdsByKey = <String, List<RowMetaPB>>{};
    final idByKey = <String, String>{};
    final keyById = <String, String>{};
    SortConditionPB? groupSortCondition;
    for (final sort in sorts) {
      if (sort.fieldId == fieldId) {
        groupSortCondition = sort.condition;
        break;
      }
    }
    for (final row in rows) {
      final value = valuesByRow[row.id]?[fieldId];
      final isEmpty =
          FormulaExpressionEvaluator.formulaText(value).trim().isEmpty;
      final canonical = isEmpty ? 'empty' : jsonEncode(_canonicalValue(value));
      final groupId = '$fieldId:${_stableHash(canonical)}';
      final previousKey = keyById[groupId];
      if (previousKey != null && previousKey != canonical) {
        throw StateError('Computed group identity collision');
      }
      keyById[groupId] = canonical;
      valuesByKey.putIfAbsent(canonical, () => isEmpty ? null : value);
      rowIdsByKey.putIfAbsent(canonical, () => <RowMetaPB>[]).add(row);
      idByKey[canonical] = groupId;
    }

    final keys = rowIdsByKey.keys.toList()
      ..sort((left, right) {
        final leftValue = valuesByKey[left];
        final rightValue = valuesByKey[right];
        final comparison = _compareValues(leftValue, rightValue);
        if (comparison == 0) return left.compareTo(right);
        return groupSortCondition == SortConditionPB.Descending
            ? -comparison
            : comparison;
      });
    return [
      for (final key in keys)
        ComputedQueryGroup(
          id: idByKey[key]!,
          fieldId: fieldId,
          name: percentageFieldIds.contains(fieldId) &&
                  valuesByKey[key] is num
              ? '${FormulaExpressionEvaluator.displayValue(
                  (valuesByKey[key]! as num) * 100,
                )}%'
              : FormulaExpressionEvaluator.displayValue(valuesByKey[key]),
          isEmpty: key == 'empty',
          rows: List.unmodifiable(rowIdsByKey[key]!),
        ),
    ];
  }

  static Object? _canonicalValue(Object? value) => switch (value) {
        null => const ['null'],
        final String text => ['text', text],
        final bool boolean => ['boolean', boolean],
        final num number => ['number', _canonicalNumber(number)],
        final DateTime date => ['date', date.toUtc().toIso8601String()],
        final FormulaDateRangeValue range => [
            'dateRange',
            range.start.toUtc().toIso8601String(),
            range.end?.toUtc().toIso8601String(),
            range.includeTime,
          ],
        final FormulaRichText text => ['richText', text.text],
        final FormulaPageReference page => ['page', page.id],
        final Set values => [
            'set',
            values.map(_canonicalValue).toList()
              ..sort(
                (left, right) =>
                    jsonEncode(left).compareTo(jsonEncode(right)),
              ),
          ],
        final Iterable values => ['list', values.map(_canonicalValue).toList()],
        final Map values => [
            'map',
            for (final entry in values.entries.toList()
              ..sort(
                (left, right) =>
                    left.key.toString().compareTo(right.key.toString()),
              ))
              [entry.key.toString(), _canonicalValue(entry.value)],
          ],
        _ => ['value', FormulaExpressionEvaluator.formulaText(value)],
      };

  static String _canonicalNumber(num value) {
    // Converting an int to double loses bits above 2^53 and merges distinct
    // groups. Retain the previous representation where it was lossless so
    // existing saved collapsed-group IDs keep working.
    if (value is int &&
        (value.toDouble() >= 9223372036854775808.0 ||
            value.toDouble().toInt() != value)) {
      return 'exact-int:$value';
    }
    return (value == 0 ? 0.0 : value.toDouble()).toString();
  }

  static String _stableHash(String value) {
    final bytes = utf8.encode(value);
    int hash(int seed) {
      var result = seed;
      for (final byte in bytes) {
        result = ((result ^ byte) * 0x01000193) & 0xffffffff;
      }
      return result;
    }

    return '${hash(0x811c9dc5).toRadixString(16).padLeft(8, '0')}'
        '${hash(0x01000193).toRadixString(16).padLeft(8, '0')}';
  }

  static Object? _computedValue({
    required RollupDefinition? rollup,
    required String fieldId,
    required String rowId,
    required Map<String, Object?> values,
    FormulaDependencyPlan? formulaPlan,
    required Map<String, Map<String, FormulaPageReference>>
        relatedPagesByField,
  }) {
    if (formulaPlan != null) {
      final relatedPages = <String, List<FormulaPageReference>>{};
      for (final entry in formulaPlan.relatedReferences.entries) {
        final relatedIds = RollupFieldService.relationIds(values[entry.key]);
        final loaded = relatedPagesByField[entry.key] ?? const {};
        relatedPages[entry.key] = RollupFieldService.resolveRelatedPages(
          relatedIds,
          loaded,
        );
      }
      return formulaPlan.evaluate(
        rowId: rowId,
        values: values,
        relatedPages: relatedPages,
      );
    }

    if (rollup == null) {
      throw StateError('Computed field $fieldId no longer has a definition');
    }
    final relatedIds = RollupFieldService.relationIds(values[rollup.relationFieldId]);
    final relatedPages = RollupFieldService.resolveRelatedPages(
      relatedIds,
      relatedPagesByField[rollup.relationFieldId] ?? const {},
    );
    if (relatedPages.any((page) => !page.properties.containsKey(rollup.targetFieldId))) {
      throw StateError('Missing Rollup target property ${rollup.targetFieldId}');
    }
    final valuesForAggregation = [
      for (final page in relatedPages) page.property(rollup.targetFieldId),
    ];
    return RollupFieldService.aggregate(
      aggregation: rollup.aggregation,
      values: valuesForAggregation,
      totalRelatedRows: relatedIds.length,
      typed: true,
    );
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

  static bool _matchesNumberFilter(
    Object? value,
    NumberFilter filter, {
    bool percentage = false,
  }) {
    if (filter.condition == NumberFilterConditionPB.NumberIsEmpty) {
      return value == null;
    }
    if (filter.condition == NumberFilterConditionPB.NumberIsNotEmpty) {
      return value is num && value.isFinite;
    }
    if (filter.content.trim().isEmpty) return true;
    final parsed = _parseFilterNumber(filter.content);
    if (parsed == null || !parsed.isFinite) return false;
    final expected = percentage ? parsed / 100 : parsed;
    if (value is! num || !value.isFinite) return false;
    final actual = value.toDouble();
    return switch (filter.condition) {
      NumberFilterConditionPB.Equal => actual == expected,
      NumberFilterConditionPB.NotEqual => actual != expected,
      NumberFilterConditionPB.LessThan => actual < expected,
      NumberFilterConditionPB.LessThanOrEqualTo => actual <= expected,
      NumberFilterConditionPB.GreaterThan => actual > expected,
      NumberFilterConditionPB.GreaterThanOrEqualTo => actual >= expected,
      NumberFilterConditionPB.NumberIsEmpty ||
      NumberFilterConditionPB.NumberIsNotEmpty => false,
      _ => throw StateError('Unsupported computed number condition'),
    };
  }

  static double? _parseFilterNumber(String value) {
    const digits = <String, String>{
      '۰': '0',
      '۱': '1',
      '۲': '2',
      '۳': '3',
      '۴': '4',
      '۵': '5',
      '۶': '6',
      '۷': '7',
      '۸': '8',
      '۹': '9',
      '٠': '0',
      '١': '1',
      '٢': '2',
      '٣': '3',
      '٤': '4',
      '٥': '5',
      '٦': '6',
      '٧': '7',
      '٨': '8',
      '٩': '9',
    };
    var normalized = value
        .trim()
        .replaceAllMapped(
          RegExp('[۰-۹٠-٩]'),
          (match) => digits[match.group(0)]!,
        )
        .replaceAll('٫', '.')
        .replaceAll('٬', '');
    if (RegExp(r'^\d{1,3}(,\d{3})+$').hasMatch(normalized)) {
      normalized = normalized.replaceAll(',', '');
    } else {
      normalized = normalized.replaceAll(',', '.');
    }
    return double.tryParse(normalized);
  }

  static bool _matchesDateFilter(Object? value, DateTimeFilter filter) {
    final condition = filter.condition;
    final isStartCondition = switch (condition) {
      DateFilterConditionPB.DateStartsOn ||
      DateFilterConditionPB.DateStartsBefore ||
      DateFilterConditionPB.DateStartsAfter ||
      DateFilterConditionPB.DateStartsOnOrBefore ||
      DateFilterConditionPB.DateStartsOnOrAfter ||
      DateFilterConditionPB.DateStartsBetween ||
      DateFilterConditionPB.DateStartIsEmpty ||
      DateFilterConditionPB.DateStartIsNotEmpty => true,
      _ => false,
    };
    final hasDateEnd = switch (value) {
      DateTime() => true,
      FormulaDateRangeValue(:final end) => end != null,
      _ => false,
    };
    final isDateValue = value is DateTime || value is FormulaDateRangeValue;
    if (condition == DateFilterConditionPB.DateStartIsEmpty ||
        condition == DateFilterConditionPB.DateEndIsEmpty) {
      return value == null ||
          (condition == DateFilterConditionPB.DateEndIsEmpty &&
              value is FormulaDateRangeValue &&
              !hasDateEnd);
    }
    if (condition == DateFilterConditionPB.DateStartIsNotEmpty ||
        condition == DateFilterConditionPB.DateEndIsNotEmpty) {
      return condition == DateFilterConditionPB.DateEndIsNotEmpty
          ? hasDateEnd
          : isDateValue;
    }
    final date = switch (value) {
      DateTime() => value,
      FormulaDateRangeValue(:final start) when isStartCondition => start,
      FormulaDateRangeValue(:final start, :final end) => end ?? start,
      _ => null,
    };
    if (date == null) return false;
    DateTime day(DateTime date) {
      final local = date.toLocal();
      return DateTime(local.year, local.month, local.day);
    }

    final valueDay = day(date);
    if (condition == DateFilterConditionPB.DateStartsBetween ||
        condition == DateFilterConditionPB.DateEndsBetween) {
      final start = filter.start == null ? null : day(filter.start!);
      final end = filter.end == null ? null : day(filter.end!);
      if (start == null && end == null) return true;
      return (start == null || !valueDay.isBefore(start)) &&
          (end == null || !valueDay.isAfter(end));
    }

    final timestamp = filter.timestamp;
    if (timestamp == null) return false;
    final targetDay = day(timestamp);
    final comparison = valueDay.compareTo(targetDay);
    return switch (condition) {
      DateFilterConditionPB.DateStartsOn ||
      DateFilterConditionPB.DateEndsOn => comparison == 0,
      DateFilterConditionPB.DateStartsBefore ||
      DateFilterConditionPB.DateEndsBefore => comparison < 0,
      DateFilterConditionPB.DateStartsAfter ||
      DateFilterConditionPB.DateEndsAfter => comparison > 0,
      DateFilterConditionPB.DateStartsOnOrBefore ||
      DateFilterConditionPB.DateEndsOnOrBefore => comparison <= 0,
      DateFilterConditionPB.DateStartsOnOrAfter ||
      DateFilterConditionPB.DateEndsOnOrAfter => comparison >= 0,
      _ => throw StateError('Unsupported computed date condition'),
    };
  }

  static int _compareValues(Object? left, Object? right) {
    if (identical(left, right)) return 0;
    if (left == null) return -1;
    if (right == null) return 1;
    // A Formula can return different types on different rows. Comparing two
    // numbers numerically but comparing a number and text by their display
    // strings creates cycles (2 < 10 < "11" < 2), so Dart's sort depends on
    // the incoming row order. Rank types first, then compare within each rank.
    final rankComparison =
        _sortValueRank(left).compareTo(_sortValueRank(right));
    if (rankComparison != 0) return rankComparison;
    if (left is num && right is num) return left.compareTo(right);
    final leftDate = switch (left) {
      final DateTime value => value,
      final FormulaDateRangeValue value => value.start,
      _ => null,
    };
    final rightDate = switch (right) {
      final DateTime value => value,
      final FormulaDateRangeValue value => value.start,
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

  static int _sortValueRank(Object value) => switch (value) {
        num() => 0,
        DateTime() || FormulaDateRangeValue() => 1,
        bool() => 2,
        _ => 3,
      };
}

class ComputedQueryResult {
  const ComputedQueryResult({
    required this.revision,
    required this.rows,
    required this.groups,
  });

  final String revision;
  final List<RowMetaPB> rows;
  final List<ComputedQueryGroup> groups;
}

class ComputedQueryGroup {
  const ComputedQueryGroup({
    required this.id,
    required this.fieldId,
    required this.name,
    required this.isEmpty,
    required this.rows,
  });

  final String id;
  final String fieldId;
  final String name;
  final bool isEmpty;
  final List<RowMetaPB> rows;
}
