import 'dart:convert';

import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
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

  static Future<FlowyResult<void, FlowyError>> save({
    required DatabaseController databaseController,
    required String fieldId,
    required RollupDefinition definition,
  }) async {
    final validationError = await _definitionValidationError(
      databaseController: databaseController,
      definition: definition,
    );
    if (validationError != null) {
      return FlowyResult.failure(FlowyError(msg: validationError));
    }

    final result = await ViewBackendService.updateViewExtra(
      viewId: databaseController.viewId,
      update: (extra) {
        final rawDefinitions = extra[_metadataKey];
        final definitions = rawDefinitions is Map
            ? Map<String, dynamic>.from(rawDefinitions)
            : <String, dynamic>{};
        final rawFormulas = extra['databaseFormulaFields'];
        if (rawFormulas is Map && rawFormulas.containsKey(fieldId)) {
          throw const FormatException(
            'این ویژگی هم‌زمان به‌عنوان Formula تعریف شده است.',
          );
        }
        definitions[fieldId] = definition.toJson();
        extra[_metadataKey] = definitions;
        ComputedFieldMetadata.markCurrent(extra);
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

  static Future<String?> _definitionValidationError({
    required DatabaseController databaseController,
    required RollupDefinition definition,
  }) async {
    final relationField = databaseController.fieldController
        .getField(definition.relationFieldId);
    if (relationField == null ||
        relationField.fieldType != FieldType.Relation) {
      return 'ویژگی ارتباطی انتخاب‌شده دیگر در دسترس نیست.';
    }

    try {
      final targetFields = await targetFieldsForRelation(
        databaseController: databaseController,
        relationFieldId: definition.relationFieldId,
      );
      final matchingFields = targetFields
          .where((field) => field.id == definition.targetFieldId)
          .toList(growable: false);
      if (matchingFields.isEmpty) {
        return 'ویژگی مقصد انتخاب‌شده دیگر در دیتابیس مرتبط وجود ندارد.';
      }

      final targetType = matchingFields.single.fieldType;
      if (definition.aggregation.requiresNumbers &&
          targetType != FieldType.Number) {
        return 'محاسبهٔ انتخاب‌شده فقط برای ویژگی عددی معتبر است.';
      }
      if (definition.aggregation.requiresDates &&
          targetType != FieldType.DateTime &&
          targetType != FieldType.CreatedTime &&
          targetType != FieldType.LastEditedTime) {
        return 'محاسبهٔ انتخاب‌شده فقط برای ویژگی تاریخ معتبر است.';
      }
    } on FormatException catch (error) {
      return error.message.toString();
    } catch (_) {
      return 'ویژگی مقصد Rollup قابل بررسی نیست.';
    }

    return null;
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

    return _loadValues(
      viewId: targetViewId,
      field: targetField,
      rowIds: relatedRowIds,
    );
  }

  static Future<List<Object?>> _loadValues({
    required String viewId,
    required FieldPB field,
    required List<String> rowIds,
  }) async {
    final values = <Object?>[];
    const batchSize = 12;
    for (var offset = 0; offset < rowIds.length; offset += batchSize) {
      final batch = rowIds.skip(offset).take(batchSize);
      values.addAll(await Future.wait(batch.map((rowId) async {
        final result = await CellBackendService.getCell(
          viewId: viewId,
          cellContext: CellContext(fieldId: field.id, rowId: rowId),
        );
        return result.fold(
          (cell) => _parseCellValue(field.fieldType, cell.data),
          (error) => throw StateError(
            'Unable to read related field "${field.name}": $error',
          ),
        );
      })));
    }
    return values;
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
    for (final fieldId in fieldIds) {
      final field = fields.firstWhere(
        (field) => field.id == fieldId,
        orElse: () => throw const FormatException('ویژگی مقصد پیدا نشد.'),
      );
      valuesByField[fieldId] = await _loadValues(
        viewId: targetViewId,
        field: field,
        rowIds: relatedRowIds,
      );
    }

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
    bool typed = false,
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
        return typed ? List<Object?>.of(nonEmpty) : nonEmpty.map(_display).join('، ');
      case RollupAggregation.showUnique:
        return typed ? uniqueValues : uniqueValues.map(_display).join('، ');
      case RollupAggregation.countAll:
        return totalRelatedRows;
      case RollupAggregation.countValues:
        return nonEmpty.length;
      case RollupAggregation.countUnique:
        return uniqueValues.length;
      case RollupAggregation.percentEmpty:
      case RollupAggregation.percentNotEmpty:
        if (totalRelatedRows == 0) return typed ? 0.0 : '0%';
        final count = aggregation == RollupAggregation.percentEmpty
            ? totalRelatedRows - nonEmpty.length
            : nonEmpty.length;
        final fraction = count / totalRelatedRows;
        return typed ? fraction : '${(fraction * 100).round()}%';
      case RollupAggregation.sum:
      case RollupAggregation.average:
      case RollupAggregation.median:
      case RollupAggregation.minimum:
      case RollupAggregation.maximum:
      case RollupAggregation.range:
        final numbers = <double>[];
        for (final value in nonEmpty) {
          final number = FormulaExpressionEvaluator.parseNumber(value);
          if (number != null && number.isFinite) numbers.add(number);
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
          RollupAggregation.earliestDate => typed ? first : _formatDate(first),
          RollupAggregation.latestDate => typed ? last : _formatDate(last),
          RollupAggregation.dateRange => typed
              ? FormulaDateRangeValue(start: first, end: last)
              : '${_formatDate(first)} – ${_formatDate(last)}',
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
    } catch (error) {
      throw FormatException('Unable to decode related cell: $error');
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

  static Future<String?> _targetViewId(String databaseId) async {
    final result = await DatabaseEventGetDefaultDatabaseViewId(
      DatabaseIdPB(value: databaseId),
    ).send();
    return result.fold((view) => view.value, (_) => null);
  }

  static Future<List<FieldPB>> _targetFields(String viewId) async {
    final result = await FieldBackendService.getFields(viewId: viewId);
    return result.fold(
      (fields) => fields,
      (error) => throw StateError('Unable to read related fields: $error'),
    );
  }

  static Future<Set<String>> _computedPropertyIds(String viewId) async {
    final result = await ViewBackendService.getView(viewId);
    final view = result.fold(
      (value) => value,
      (error) => throw StateError('Unable to read related view: $error'),
    );
    if (view.extra.isEmpty) return <String>{};
    final decoded = jsonDecode(view.extra);
    if (decoded is! Map) {
      throw const FormatException('Invalid related view metadata');
    }
    final fieldIds = <String>{};
    for (final key in ['databaseFormulaFields', _metadataKey]) {
      final fields = decoded[key];
      if (fields is Map) {
        fieldIds.addAll(fields.keys.map((id) => '$id'));
      }
    }
    return fieldIds;
  }
}
