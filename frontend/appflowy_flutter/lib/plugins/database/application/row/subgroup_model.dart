import 'dart:convert';

import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';

/// Per-view secondary grouping, independent of the existing Rust primary group.
class SubgroupSettings {
  const SubgroupSettings({this.fieldId, this.hideEmpty = false});
  static const key = 'databaseSubgroupV1';
  final String? fieldId;
  final bool hideEmpty;

  factory SubgroupSettings.read(Map extra) {
    final raw = extra[key];
    if (raw == null) return const SubgroupSettings();
    if (raw is! Map || raw['version'] != 1 ||
        (raw['fieldId'] != null && (raw['fieldId'] is! String || raw['fieldId'] == '')) ||
        (raw['hideEmpty'] != null && raw['hideEmpty'] is! bool)) {
      throw const FormatException('Invalid subgroup configuration');
    }
    return SubgroupSettings(fieldId: raw['fieldId'] as String?,
      hideEmpty: raw['hideEmpty'] == true);
  }

  factory SubgroupSettings.fromExtra(String raw) {
    final extra = raw.isEmpty ? <String,dynamic>{} : jsonDecode(raw);
    if (extra is! Map) throw const FormatException('Invalid view metadata');
    return SubgroupSettings.read(extra);
  }

  void write(Map<String,dynamic> extra) {
    final previous = extra[key];
    extra[key] = {
      if (previous is Map) ...Map<String,dynamic>.from(previous),
      'version':1, 'fieldId':fieldId, 'hideEmpty':hideEmpty,
    };
  }
  bool same(SubgroupSettings other) => fieldId == other.fieldId && hideEmpty == other.hideEmpty;
}

class SubgroupBucket {
  const SubgroupBucket(this.id,this.label);
  final String id;
  final String label;
}

class SubgroupPartition<T> {
  const SubgroupPartition(this.bucket,this.rows);
  final SubgroupBucket bucket;
  final List<T> rows;
}

class SubgroupModel {
  static const empty = 'empty';
  static const unknown = 'unknown';
  static const checked = 'checked';
  static const unchecked = 'unchecked';
  static String optionKey(String id) => 'option:$id';

  static bool supports(FieldType type) => type == FieldType.SingleSelect ||
      type == FieldType.MultiSelect || type == FieldType.Checkbox;

  static List<SelectOptionPB> options(FieldPB field) {
    return switch(field.fieldType) {
      FieldType.SingleSelect => SingleSelectTypeOptionPB.fromBuffer(field.typeOptionData).options,
      FieldType.MultiSelect => MultiSelectTypeOptionPB.fromBuffer(field.typeOptionData).options,
      _ => const <SelectOptionPB>[],
    };
  }

  /// Group keys use stable option IDs (not labels), so renames do not merge groups.
  static List<SubgroupBucket> buckets(FieldPB field) {
    if (field.fieldType == FieldType.Checkbox) {
      return const [SubgroupBucket(checked,''),SubgroupBucket(unchecked,'')];
    }
    if (!supports(field.fieldType)) return const [];
    return [
      for(final option in options(field)) SubgroupBucket(optionKey(option.id),option.name),
      const SubgroupBucket(empty,''),
    ];
  }

  static Set<String> decode(FieldPB field,List<int> data) {
    try {
      if (field.fieldType == FieldType.Checkbox) {
        return {data.isNotEmpty && CheckboxCellDataPB.fromBuffer(data).isChecked
          ? checked : unchecked};
      }
      if (!supports(field.fieldType)) return {unknown};
      if (data.isEmpty) return {empty};
      final ids = SelectOptionCellDataPB.fromBuffer(data).selectOptions.map((o)=>o.id).toSet();
      if (ids.isEmpty) return {empty};
      final known = options(field).map((o)=>o.id).toSet();
      if (field.fieldType == FieldType.SingleSelect && ids.length > 1) return {unknown};
      return {
        for(final id in ids) if(known.contains(id)) optionKey(id) else unknown,
      };
    } catch (_) {
      return {unknown};
    }
  }

  /// Preserve primary-group row order, include a multi-select row once in
  /// each matching subgroup and never hide failed/unloaded cell values.
  static List<SubgroupPartition<T>> partition<T>({
    required Iterable<T> rows,
    required String Function(T) id,
    required List<SubgroupBucket> buckets,
    required Map<String,Set<String>> values,
    required bool hideEmpty,
  }) {
    final ordered = [...buckets,const SubgroupBucket(unknown,'')];
    final groups = {for(final bucket in ordered) bucket.id:<T>[]};
    final seen = <String>{};
    for(final row in rows) {
      final rowId = id(row);
      if(!seen.add(rowId)) continue;
      final keys = values[rowId];
      if(keys == null || keys.isEmpty) {
        groups[unknown]!.add(row);
        continue;
      }
      final destinations = keys.map((key)=>groups.containsKey(key)?key:unknown).toSet();
      for(final key in destinations) {
        groups[key]!.add(row);
      }
    }
    return [
      for(final bucket in ordered)
        if((bucket.id != unknown && !hideEmpty) || groups[bucket.id]!.isNotEmpty)
          SubgroupPartition(bucket,groups[bucket.id]!),
    ];
  }
}
