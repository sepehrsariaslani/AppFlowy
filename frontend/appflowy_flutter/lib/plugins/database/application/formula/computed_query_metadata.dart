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
  static const version = 1;

  final List<DatabaseFilter> filters;
  final List<DatabaseSort> sorts;

  static ComputedQueryMetadata read(String rawExtra) {
    if (rawExtra.isEmpty) {
      return ComputedQueryMetadata(filters: const [], sorts: const []);
    }
    final root = jsonDecode(rawExtra);
    if (root is! Map) throw const FormatException('Invalid view metadata');
    final value = root[key];
    if (value == null) {
      return ComputedQueryMetadata(filters: const [], sorts: const []);
    }
    if (value is! Map || value['version'] != version) {
      throw const FormatException('Unsupported computed query metadata');
    }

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
      final content = item['content'];
      if (id is! String || id.isEmpty ||
          fieldId is! String || fieldId.isEmpty ||
          conditionValue is! int || content is! String) {
        throw const FormatException('Invalid computed filter fields');
      }
      if (!filterIds.add(id)) {
        throw const FormatException('Duplicate computed filter id');
      }
      final condition = TextFilterConditionPB.valueOf(conditionValue);
      if (condition == null) {
        throw const FormatException('Unknown computed filter condition');
      }
      filters.add(TextFilter(
        filterId: id,
        fieldId: fieldId,
        fieldType: FieldType.RichText,
        condition: condition,
        content: content,
      ));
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
      ));
    }
    return ComputedQueryMetadata(
      filters: List.unmodifiable(filters),
      sorts: List.unmodifiable(sorts),
    );
  }

  static void write(
    Map<String, dynamic> extra, {
    required List<DatabaseFilter> filters,
    required List<DatabaseSort> sorts,
  }) {
    if (filters.any((filter) => filter is! TextFilter)) {
      throw const FormatException('Unsupported computed filter type');
    }
    final current = extra[key];
    if (current != null &&
        (current is! Map || current['version'] != version)) {
      throw const FormatException('Unsupported computed query metadata');
    }
    extra[key] = {
      'version': version,
      'filters': [
        for (final filter in filters.cast<TextFilter>())
          {
            'id': filter.filterId,
            'fieldId': filter.fieldId,
            'condition': filter.condition.value,
            'content': filter.content,
          },
      ],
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
