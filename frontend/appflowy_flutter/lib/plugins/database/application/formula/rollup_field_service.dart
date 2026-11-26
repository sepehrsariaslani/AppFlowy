import 'dart:convert';

import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:intl/intl.dart';

class RollupFieldService {
  static const _metadataKey = 'databaseRollupFields';
  static final Map<String, Future<String?>> _viewIdsByDatabase = {};
  static final Map<String, Future<List<FieldPB>>> _fieldsByView = {};
  static final Map<String, Future<Set<String>>> _computedFieldsByView = {};

  static Future<FlowyResult<void, FlowyError>> save({
    required DatabaseController databaseController,
    required String fieldId,
    required RollupDefinition definition,
  }) async {
    final result = await ViewBackendService.updateViewExtra(
      viewId: databaseController.viewId,
      update: (extra) {
        final rawDefinitions = extra[_metadataKey];
        final definitions = rawDefinitions is Map
            ? Map<String, dynamic>.from(rawDefinitions)
            : <String, dynamic>{};
        definitions[fieldId] = definition.toJson();
        extra[_metadataKey] = definitions;
      },
    );

    return result.fold(
      (_) {
        databaseController.setRollupField(fieldId, definition);
        return FlowyResult.success(null);
      },
      FlowyResult.failure,
    );
  }

  static Future<List<FieldInfo>> targetFieldsForRelation({
    required DatabaseController databaseController,
    required String relationFieldId,
  }) async {
    final relationField =
        databaseController.fieldController.getField(relationFieldId);
    if (relationField == null ||
        relationField.fieldType != FieldType.Relation) {
      throw const FormatException('ویژگی ارتباطی پیدا نشد.');
    }

    final relationOption =
        RelationTypeOptionPB.fromBuffer(relationField.field.typeOptionData);
    if (relationOption.databaseId.isEmpty) {
      throw const FormatException(
        'ابتدا دیتابیس مقصد را برای ارتباط انتخاب کن.',
      );
    }

    final targetViewId = await _targetViewId(relationOption.databaseId);
    if (targetViewId == null) {
      throw const FormatException('نمای دیتابیس مرتبط پیدا نشد.');
    }
    final fields = await _targetFields(targetViewId);
    final computedFieldIds = await _computedPropertyIds(targetViewId);
    return fields
        .where((field) => !computedFieldIds.contains(field.id))
        .map(FieldInfo.initial)
        .toList(growable: false);
  }

  static Future<List<Object?>> loadRelatedValues({
    required DatabaseController databaseController,
    required String relationFieldId,
    required String targetFieldId,
    required List<String> relatedRowIds,
  }) async {
    final relationField =
        databaseController.fieldController.getField(relationFieldId);
    if (relationField == null ||
        relationField.fieldType != FieldType.Relation) {
      throw const FormatException('ویژگی ارتباطی پیدا نشد.');
    }

    final relationOption =
        RelationTypeOptionPB.fromBuffer(relationField.field.typeOptionData);
    final targetViewId = await _targetViewId(relationOption.databaseId);
    if (targetViewId == null) {
      throw const FormatException('نمای دیتابیس مرتبط پیدا نشد.');
    }
    final targetFields = await _targetFields(targetViewId);
    final computedFieldIds = await _computedPropertyIds(targetViewId);
    if (computedFieldIds.contains(targetFieldId)) {
      throw const FormatException(
        'Rollupهای تودرتو و propertyهای فرمولی فعلاً ورودی Rollup نیستند.',
      );
    }
    final targetField = targetFields.firstWhere(
      (field) => field.id == targetFieldId,
      orElse: () => throw const FormatException('ویژگی مقصد پیدا نشد.'),
    );

    return Future.wait(
      relatedRowIds.map(
        (rowId) async {
          final result = await CellBackendService.getCell(
            viewId: targetViewId,
            cellContext: CellContext(fieldId: targetFieldId, rowId: rowId),
          );
          return result.fold(
            (cell) => _parseCellValue(targetField.fieldType, cell.data),
            (error) => throw StateError(
              'خواندن مقدار «${targetField.name}» از ردیف مرتبط انجام نشد: $error',
            ),
          );
        },
      ),
    );
  }

  static Future<Map<String, FormulaPageReference>> loadRelatedPages({
    required DatabaseController databaseController,
    required String relationFieldId,
    required Set<String> targetFieldIds,
    required List<String> relatedRowIds,
  }) async {
    if (relatedRowIds.isEmpty) return const {};

    final relationField =
        databaseController.fieldController.getField(relationFieldId);
    if (relationField == null ||
        relationField.fieldType != FieldType.Relation) {
      throw const FormatException('ویژگی ارتباطی پیدا نشد.');
    }
    final relationOption =
        RelationTypeOptionPB.fromBuffer(relationField.field.typeOptionData);
    final targetViewId = await _targetViewId(relationOption.databaseId);
    if (targetViewId == null) {
      throw const FormatException('نمای دیتابیس مرتبط پیدا نشد.');
    }

    final fields = await _targetFields(targetViewId);
    final computedFieldIds = await _computedPropertyIds(targetViewId);
    if (targetFieldIds.any(computedFieldIds.contains)) {
      throw const FormatException(
        'propertyهای فرمولی و Rollup مقصد فعلاً قابل‌خواندن نیستند.',
      );
    }
    final primaryField = fields.where((field) => field.isPrimary).firstOrNull;
    final fieldIds = <String>{
      ...targetFieldIds,
      if (primaryField != null && !computedFieldIds.contains(primaryField.id))
        primaryField.id,
    };

    final valuesByField = <String, List<Object?>>{};
    await Future.wait(
      fieldIds.map((fieldId) async {
        valuesByField[fieldId] = await loadRelatedValues(
          databaseController: databaseController,
          relationFieldId: relationFieldId,
          targetFieldId: fieldId,
          relatedRowIds: relatedRowIds,
        );
      }),
    );

    return {
      for (var rowIndex = 0; rowIndex < relatedRowIds.length; rowIndex++)
        relatedRowIds[rowIndex]: FormulaPageReference(
          id: relatedRowIds[rowIndex],
          primaryFieldId:
              primaryField != null && fieldIds.contains(primaryField.id)
                  ? primaryField.id
                  : null,
          properties: {
            for (final entry in valuesByField.entries)
              entry.key: entry.value[rowIndex],
          },
        ),
    };
  }

  static Object? aggregate({
    required RollupAggregation aggregation,
    required List<Object?> values,
    required int totalRelatedRows,
  }) {
    final nonEmpty = values.where(_hasValue).toList(growable: false);
    final uniqueValues = <Object?>[];
    final seen = <String>{};
    for (final value in nonEmpty) {
      final key = _display(value);
      if (seen.add(key)) uniqueValues.add(value);
    }

    switch (aggregation) {
      case RollupAggregation.showOriginal:
        return values.where(_hasValue).map(_display).join('، ');
      case RollupAggregation.showUnique:
        return uniqueValues.map(_display).join('، ');
      case RollupAggregation.countAll:
        return totalRelatedRows;
      case RollupAggregation.countValues:
        return nonEmpty.length;
      case RollupAggregation.countUnique:
        return uniqueValues.length;
      case RollupAggregation.percentEmpty:
      case RollupAggregation.percentNotEmpty:
        if (totalRelatedRows == 0) return '0%';
        final count = aggregation == RollupAggregation.percentEmpty
            ? totalRelatedRows - nonEmpty.length
            : nonEmpty.length;
        return '${((count / totalRelatedRows) * 100).round()}%';
      case RollupAggregation.sum:
      case RollupAggregation.average:
      case RollupAggregation.median:
      case RollupAggregation.minimum:
      case RollupAggregation.maximum:
      case RollupAggregation.range:
        final numbers = <double>[];
        for (final value in nonEmpty) {
          final number = FormulaExpressionEvaluator.parseNumber(value);
          if (number != null) numbers.add(number);
        }
        if (numbers.isEmpty) return null;
        numbers.sort();
        final minimum = numbers.first;
        final maximum = numbers.last;
        return switch (aggregation) {
          RollupAggregation.sum => numbers.reduce((a, b) => a + b),
          RollupAggregation.average =>
            numbers.reduce((a, b) => a + b) / numbers.length,
          RollupAggregation.median => numbers.length.isOdd
              ? numbers[numbers.length ~/ 2]
              : (numbers[(numbers.length ~/ 2) - 1] +
                      numbers[numbers.length ~/ 2]) /
                  2,
          RollupAggregation.minimum => minimum,
          RollupAggregation.maximum => maximum,
          RollupAggregation.range => maximum - minimum,
          _ => null,
        };
      case RollupAggregation.earliestDate:
      case RollupAggregation.latestDate:
      case RollupAggregation.dateRange:
        final dates = nonEmpty.map(_dateValue).whereType<DateTime>().toList()
          ..sort();
        if (dates.isEmpty) return null;
        final first = dates.first;
        final last = dates.last;
        return switch (aggregation) {
          RollupAggregation.earliestDate => _formatDate(first),
          RollupAggregation.latestDate => _formatDate(last),
          RollupAggregation.dateRange =>
            '${_formatDate(first)} – ${_formatDate(last)}',
          _ => null,
        };
    }
  }

  static Object? _parseCellValue(FieldType fieldType, List<int> data) {
    if (data.isEmpty) return null;
    try {
      return switch (fieldType) {
        FieldType.RichText ||
        FieldType.Number ||
        FieldType.URL ||
        FieldType.Summary ||
        FieldType.Translate =>
          utf8.decode(data),
        FieldType.Checkbox => CheckboxCellDataPB.fromBuffer(data).isChecked,
        FieldType.SingleSelect => SelectOptionCellDataPB.fromBuffer(data)
                .selectOptions
                .map((option) => option.name)
                .firstOrNull ??
            '',
        FieldType.MultiSelect => SelectOptionCellDataPB.fromBuffer(data)
            .selectOptions
            .map((option) => option.name)
            .toList(growable: false),
        FieldType.DateTime => _parseDateCell(data),
        FieldType.CreatedTime ||
        FieldType.LastEditedTime =>
          _parseTimestamp(TimestampCellDataPB.fromBuffer(data)),
        FieldType.Time => TimeCellDataPB.fromBuffer(data).time.toInt(),
        FieldType.Checklist => ChecklistCellDataPB.fromBuffer(data).percentage,
        FieldType.Relation =>
          RelationCellDataPB.fromBuffer(data).rowIds.toList(growable: false),
        FieldType.Media => MediaCellDataPB.fromBuffer(data).files.length,
        _ => utf8.decode(data),
      };
    } catch (_) {
      return null;
    }
  }

  static DateTime? _dateFromSeconds(int? seconds) => seconds == null
      ? null
      : DateTime.fromMillisecondsSinceEpoch(seconds * 1000);

  static Object? _parseDateCell(List<int> data) {
    final cell = DateCellDataPB.fromBuffer(data);
    if (!cell.hasTimestamp()) return null;
    final start = _dateFromSeconds(cell.timestamp.toInt());
    if (start == null) return null;
    if (!cell.isRange || !cell.hasEndTimestamp()) return start;
    return FormulaDateRangeValue(
      start: start,
      end: _dateFromSeconds(cell.endTimestamp.toInt()),
    );
  }

  static DateTime? _parseTimestamp(TimestampCellDataPB data) {
    if (data.dateTime.isNotEmpty) return DateTime.tryParse(data.dateTime);
    return data.hasTimestamp()
        ? _dateFromSeconds(data.timestamp.toInt())
        : null;
  }

  static DateTime? _dateValue(Object? value) {
    if (value is DateTime) return value;
    if (value is FormulaDateRangeValue) return value.start;
    if (value is num) return _dateFromSeconds(value.toInt());
    if (value is String) return DateTime.tryParse(value);
    return null;
  }

  static bool _hasValue(Object? value) {
    if (value == null) return false;
    if (value is String) return value.trim().isNotEmpty;
    if (value is Iterable) return value.isNotEmpty;
    return true;
  }

  static String _display(Object? value) {
    if (value is DateTime) return _formatDate(value);
    return FormulaExpressionEvaluator.displayValue(value);
  }

  static String _formatDate(DateTime value) => DateFormat.yMd().format(value);

  static Future<String?> _targetViewId(String databaseId) {
    final cached = _viewIdsByDatabase[databaseId];
    if (cached != null) {
      return cached.then((viewId) {
        if (viewId == null) _viewIdsByDatabase.remove(databaseId);
        return viewId;
      });
    }
    final request = () async {
      try {
        final result = await DatabaseEventGetDefaultDatabaseViewId(
          DatabaseIdPB(value: databaseId),
        ).send();
        return result.fold((view) => view.value, (_) => null);
      } catch (_) {
        return null;
      }
    }();
    _viewIdsByDatabase[databaseId] = request;
    return request;
  }

  static Future<List<FieldPB>> _targetFields(String viewId) async {
    final cached = _fieldsByView[viewId];
    if (cached != null) {
      final fields = await cached;
      if (fields.isNotEmpty) return fields;
      if (identical(_fieldsByView[viewId], cached)) {
        await _fieldsByView.remove(viewId);
      }
    }
    final request = () async {
      try {
        final result = await FieldBackendService.getFields(viewId: viewId);
        return result.fold((fields) => fields, (_) => const <FieldPB>[]);
      } catch (_) {
        return const <FieldPB>[];
      }
    }();
    _fieldsByView[viewId] = request;
    return request;
  }

  static Future<Set<String>> _computedPropertyIds(String viewId) {
    return _computedFieldsByView.putIfAbsent(viewId, () async {
      try {
        final result = await ViewBackendService.getView(viewId);
        final view = result.fold((value) => value, (_) => null);
        if (view == null || view.extra.isEmpty) return <String>{};
        final decoded = jsonDecode(view.extra);
        if (decoded is! Map) return <String>{};
        final fieldIds = <String>{};
        for (final key in ['databaseFormulaFields', _metadataKey]) {
          final fields = decoded[key];
          if (fields is Map) {
            fieldIds.addAll(fields.keys.map((id) => '$id'));
          }
        }
        return fieldIds;
      } catch (_) {
        return <String>{};
      }
    });
  }
}
