import 'dart:convert';

import 'package:appflowy/plugins/database/application/field/filter_entities.dart';
import 'package:appflowy/plugins/database/application/field/sort_entities.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';

/// Per-view persistence for computed filters and sorts. They stay out of the
/// native filter/sort model because that model only reads stored cell values.
class ComputedQueryMetadata {
  ComputedQueryMetadata({
    required this.filters,
    required this.sorts,
  });

  static const key = 'databaseComputedQueries';
  static const legacyVersion = 1;
  static const version = 2;

  final List<DatabaseFilter> filters;
  final List<DatabaseSort> sorts;

  static ComputedQueryMetadata read(String rawExtra) {
    if (rawExtra.isEmpty) {
      return ComputedQueryMetadata(filters: const [], sorts: const []);
    }
    final root = jsonDecode(rawExtra);
    if (root is! Map) throw const FormatException('Invalid view metadata');
    return readExtra(Map<String, dynamic>.from(root));
  }

  static ComputedQueryMetadata readExtra(Map<String, dynamic> extra) {
    final value = extra[key];
    if (value == null) {
      return ComputedQueryMetadata(filters: const [], sorts: const []);
    }
    if (value is! Map ||
        value['version'] is! int ||
        (value['version'] != legacyVersion && value['version'] != version)) {
      throw const FormatException('Unsupported computed query metadata');
    }
    final metadataVersion = value['version'] as int;

    final filters = <DatabaseFilter>[];
    final filterIds = <String>{};
    final rawFilters = value['filters'];
    if (rawFilters is! List) {
      throw const FormatException('Invalid computed filters');
    }
    for (final item in rawFilters) {
      if (item is! Map) throw const FormatException('Invalid computed filter');
      final id = item['id'];
      final fieldId = item['fieldId'];
      final conditionValue = item['condition'];
      if (id is! String || id.isEmpty ||
          fieldId is! String || fieldId.isEmpty ||
          conditionValue is! int) {
        throw const FormatException('Invalid computed filter fields');
      }
      if (!filterIds.add(id)) {
        throw const FormatException('Duplicate computed filter id');
      }

      final kind = metadataVersion == legacyVersion ? 'text' : item['type'];
      switch (kind) {
        case 'text':
          final textContent = item['content'];
          final textCondition = TextFilterConditionPB.valueOf(conditionValue);
          if (textContent is! String || textCondition == null) {
            throw const FormatException('Invalid computed text filter');
          }
          filters.add(TextFilter(
            filterId: id,
            fieldId: fieldId,
            fieldType: FieldType.RichText,
            condition: textCondition,
            content: textContent,
          ),);
          break;
        case 'number':
          final numberContent = item['content'];
          final numberCondition =
              NumberFilterConditionPB.valueOf(conditionValue);
          if (numberContent is! String || numberCondition == null) {
            throw const FormatException('Invalid computed number filter');
          }
          filters.add(NumberFilter(
            filterId: id,
            fieldId: fieldId,
            fieldType: FieldType.Number,
            condition: numberCondition,
            content: numberContent,
          ),);
          break;
        case 'date':
          final dateCondition = DateFilterConditionPB.valueOf(conditionValue);
          if (dateCondition == null) {
            throw const FormatException('Invalid computed date condition');
          }
          filters.add(DateTimeFilter(
            filterId: id,
            fieldId: fieldId,
            fieldType: FieldType.DateTime,
            condition: dateCondition,
            timestamp: _readDate(item, 'timestamp'),
            start: _readDate(item, 'start'),
            end: _readDate(item, 'end'),
          ),);
          break;
        default:
          throw const FormatException('Unknown computed filter type');
      }
    }

    final sorts = <DatabaseSort>[];
    final sortIds = <String>{};
    final rawSorts = value['sorts'];
    if (rawSorts is! List) {
      throw const FormatException('Invalid computed sorts');
    }
    for (final item in rawSorts) {
      if (item is! Map) throw const FormatException('Invalid computed sort');
      final id = item['id'];
      final fieldId = item['fieldId'];
      final conditionValue = item['condition'];
      if (id is! String || id.isEmpty ||
          fieldId is! String || fieldId.isEmpty ||
          conditionValue is! int) {
        throw const FormatException('Invalid computed sort fields');
      }
      if (!sortIds.add(id)) {
        throw const FormatException('Duplicate computed sort id');
      }
      final condition = SortConditionPB.valueOf(conditionValue);
      if (condition == null) {
        throw const FormatException('Unknown computed sort condition');
      }
      sorts.add(DatabaseSort(
        sortId: id,
        fieldId: fieldId,
        condition: condition,
      ),);
    }
    return ComputedQueryMetadata(
      filters: List.unmodifiable(filters),
      sorts: List.unmodifiable(sorts),
    );
  }

  static DateTime? _readDate(Map item, String key) {
    final value = item[key];
    if (value == null) return null;
    if (value is! String) {
      throw FormatException('Invalid computed date value: $key');
    }
    final date = DateTime.tryParse(value);
    if (date == null) {
      throw FormatException('Invalid computed date value: $key');
    }
    return date;
  }

  static void write(
    Map<String, dynamic> extra, {
    required List<DatabaseFilter> filters,
    required List<DatabaseSort> sorts,
  }) {
    final current = extra[key];
    if (current != null &&
        (current is! Map ||
            current['version'] is! int ||
            (current['version'] != legacyVersion &&
                current['version'] != version))) {
      throw const FormatException('Unsupported computed query metadata');
    }
    final serializedFilters = <Map<String, Object?>>[];
    for (final filter in filters) {
      switch (filter) {
        case TextFilter():
          serializedFilters.add({
            'id': filter.filterId,
            'fieldId': filter.fieldId,
            'type': 'text',
            'condition': filter.condition.value,
            'content': filter.content,
          });
          break;
        case NumberFilter():
          serializedFilters.add({
            'id': filter.filterId,
            'fieldId': filter.fieldId,
            'type': 'number',
            'condition': filter.condition.value,
            'content': filter.content,
          });
          break;
        case DateTimeFilter():
          serializedFilters.add({
            'id': filter.filterId,
            'fieldId': filter.fieldId,
            'type': 'date',
            'condition': filter.condition.value,
            'timestamp': filter.timestamp?.toIso8601String(),
            'start': filter.start?.toIso8601String(),
            'end': filter.end?.toIso8601String(),
          });
          break;
        default:
          throw const FormatException('Unsupported computed filter type');
      }
    }
    extra[key] = {
      'version': version,
      'filters': serializedFilters,
      'sorts': [
        for (final sort in sorts)
          {
            'id': sort.sortId,
            'fieldId': sort.fieldId,
            'condition': sort.condition.value,
          },
      ],
    };
  }
}
