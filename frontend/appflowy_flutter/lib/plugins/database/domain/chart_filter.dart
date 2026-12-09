import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/grid/application/filter/select_option_loader.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:collection/collection.dart';

enum ChartFilterOperator {
  equals, notEquals, contains, notContains, greater, greaterOrEqual,
  less, lessOrEqual, empty, notEmpty, checked, unchecked, before, after, onDate,
  hasOption, lacksOption,
}

List<ChartFilterOperator> chartOperators(FieldType type) => switch (type) {
  FieldType.RichText || FieldType.URL => [
    ChartFilterOperator.equals, ChartFilterOperator.notEquals,
    ChartFilterOperator.contains, ChartFilterOperator.notContains,
    ChartFilterOperator.empty, ChartFilterOperator.notEmpty,
  ],
  FieldType.Number => [
    ChartFilterOperator.equals, ChartFilterOperator.notEquals,
    ChartFilterOperator.greater, ChartFilterOperator.greaterOrEqual,
    ChartFilterOperator.less, ChartFilterOperator.lessOrEqual,
    ChartFilterOperator.empty, ChartFilterOperator.notEmpty,
  ],
  FieldType.Checkbox => [ChartFilterOperator.checked, ChartFilterOperator.unchecked],
  FieldType.SingleSelect || FieldType.MultiSelect => [
    ChartFilterOperator.hasOption, ChartFilterOperator.lacksOption,
    ChartFilterOperator.empty, ChartFilterOperator.notEmpty,
  ],
  FieldType.DateTime => [
    ChartFilterOperator.onDate, ChartFilterOperator.before, ChartFilterOperator.after,
    ChartFilterOperator.empty, ChartFilterOperator.notEmpty,
  ],
  _ => const [],
};

bool chartOperatorNeedsValue(ChartFilterOperator op) => ![
  ChartFilterOperator.empty, ChartFilterOperator.notEmpty,
  ChartFilterOperator.checked, ChartFilterOperator.unchecked,
].contains(op);

List<SelectOptionPB> chartFilterOptions(FieldInfo field) {
  if (field.fieldType == FieldType.SingleSelect) {
    return const SingleSelectOptionFilterDelegateImpl().getOptions(field);
  }
  if (field.fieldType == FieldType.MultiSelect) {
    return const MultiSelectOptionFilterDelegateImpl().getOptions(field);
  }
  return [];
}

double? parseChartNumber(Object? value) {
  if (value is num) return value.isFinite ? value.toDouble() : null;
  if (value is! String) return null;
  var normalized = value.trim().replaceAll(',', '').replaceAll('٬', '')
      .replaceAll('٫', '.').replaceAll('−', '-');
  const persian = '۰۱۲۳۴۵۶۷۸۹';
  const arabic = '٠١٢٣٤٥٦٧٨٩';
  for (var index = 0; index < 10; index++) {
    normalized = normalized.replaceAll(persian[index], '$index')
        .replaceAll(arabic[index], '$index');
  }
  final result = double.tryParse(normalized);
  return result != null && result.isFinite ? result : null;
}

int chartDateKey(DateTime date) => date.year * 10000 + date.month * 100 + date.day;

DateTime? chartFilterDate(String value) {
  if (!RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(value)) return null;
  final date = DateTime.tryParse(value);
  if (date == null || chartDateString(date) != value) return null;
  return date;
}
String chartDateString(DateTime date) => '${date.year.toString().padLeft(4, '0')}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';

class ChartFilterRule {
  const ChartFilterRule({required this.fieldId, required this.fieldType,
    required this.operator, this.value = '',});
  final String fieldId;
  final int fieldType;
  final ChartFilterOperator operator;
  final String value;

  static ChartFilterRule? fromJson(Object? raw) {
    if (raw is! Map || raw['field_id'] is! String || raw['field_type'] is! int ||
        raw['operator'] is! String || raw['value'] is! String) {
      return null;
    }
    final op = ChartFilterOperator.values.firstWhereOrNull((item) => item.name == raw['operator']);
    if (op == null || (raw['field_id'] as String).isEmpty) return null;
    return ChartFilterRule(fieldId: raw['field_id'] as String,
      fieldType: raw['field_type'] as int, operator: op, value: raw['value'] as String,);
  }

  Map<String, Object?> toJson() => {
    'field_id': fieldId, 'field_type': fieldType, 'operator': operator.name, 'value': value,
  };

  bool isValidFor(List<FieldInfo> fields) {
    final field = fields.firstWhereOrNull((item) => item.id == fieldId);
    if (field == null || field.fieldType.value != fieldType ||
        !chartOperators(field.fieldType).contains(operator)) {
      return false;
    }
    if (!chartOperatorNeedsValue(operator)) return true;
    if (value.trim().isEmpty) return false;
    if (field.fieldType == FieldType.Number) return parseChartNumber(value) != null;
    if (field.fieldType == FieldType.DateTime) return chartFilterDate(value) != null;
    if (field.fieldType == FieldType.SingleSelect || field.fieldType == FieldType.MultiSelect) {
      try { return chartFilterOptions(field).any((option) => option.id == value); }
      catch (_) { return false; }
    }
    return true;
  }

  bool matches(Object? cell) {
    final type = FieldType.valueOf(fieldType);
    if (type == null) return false;
    final empty = switch (type) {
      FieldType.SingleSelect || FieldType.MultiSelect =>
        cell is! SelectOptionCellDataPB || cell.selectOptions.isEmpty,
      FieldType.DateTime => cell is! DateCellDataPB || !cell.hasTimestamp(),
      _ => cell == null || (cell is String && cell.trim().isEmpty),
    };
    if (operator == ChartFilterOperator.empty) return empty;
    if (operator == ChartFilterOperator.notEmpty) return !empty;
    if (type == FieldType.Checkbox) {
      final checked = cell is CheckboxCellDataPB && cell.isChecked;
      return operator == ChartFilterOperator.checked ? checked : !checked;
    }
    if (type == FieldType.SingleSelect || type == FieldType.MultiSelect) {
      final has = cell is SelectOptionCellDataPB &&
          cell.selectOptions.any((option) => option.id == value);
      return operator == ChartFilterOperator.hasOption ? has : !has;
    }
    if (empty) return false;
    if (type == FieldType.Number) {
      final left = parseChartNumber(cell);
      final right = parseChartNumber(value);
      if (left == null || right == null) return false;
      return switch (operator) {
        ChartFilterOperator.equals => left == right,
        ChartFilterOperator.notEquals => left != right,
        ChartFilterOperator.greater => left > right,
        ChartFilterOperator.greaterOrEqual => left >= right,
        ChartFilterOperator.less => left < right,
        ChartFilterOperator.lessOrEqual => left <= right,
        _ => false,
      };
    }
    if (type == FieldType.DateTime) {
      if (cell is! DateCellDataPB || !cell.hasTimestamp()) return false;
      final target = chartFilterDate(value);
      if (target == null) return false;
      try {
        final left = chartDateKey(DateTime.fromMillisecondsSinceEpoch(cell.timestamp.toInt() * 1000));
        final right = chartDateKey(target);
        return switch (operator) {
          ChartFilterOperator.onDate => left == right,
          ChartFilterOperator.before => left < right,
          ChartFilterOperator.after => left > right,
          _ => false,
        };
      } catch (_) { return false; }
    }
    if (cell is! String) return false;
    final left = cell.trim().toLowerCase();
    final right = value.trim().toLowerCase();
    return switch (operator) {
      ChartFilterOperator.equals => left == right,
      ChartFilterOperator.notEquals => left != right,
      ChartFilterOperator.contains => left.contains(right),
      ChartFilterOperator.notContains => !left.contains(right),
      _ => false,
    };
  }
}

class ChartFilterSettings {
  const ChartFilterSettings({this.matchAny = false, this.rules = const [],
    this.groups = const [], this.malformed = false, this.original,});
  static const maxRules = 12;
  static const maxGroupsPerLevel = 4;
  static const maxGroups = 8;
  static const maxNestingDepth = 2;
  final bool matchAny;
  final List<ChartFilterRule> rules;
  final List<ChartFilterSettings> groups;
  final bool malformed;
  final Object? original;

  int get ruleCount => rules.length +
      groups.fold<int>(0, (count, group) => count + group.ruleCount);

  int get groupCount => groups.length +
      groups.fold<int>(0, (count, group) => count + group.groupCount);

  bool get hasConditions => ruleCount > 0;

  Iterable<ChartFilterRule> get allRules => [
        ...rules,
        for (final group in groups) ...group.allRules,
      ];

  factory ChartFilterSettings.fromJson(Object? raw) {
    if (raw == null) return const ChartFilterSettings();
    if (raw is! Map || raw['rules'] is! List || raw['match_any'] is! bool ||
        (raw['groups'] != null && raw['groups'] is! List)) {
      return ChartFilterSettings(malformed: true, original: raw);
    }
    final rules = <ChartFilterRule>[];
    for (final item in raw['rules'] as List) {
      final rule = ChartFilterRule.fromJson(item);
      if (rule == null) return ChartFilterSettings(malformed: true, original: raw);
      rules.add(rule);
    }
    final groups = <ChartFilterSettings>[];
    for (final item in (raw['groups'] as List? ?? const [])) {
      if (item is! Map) {
        return ChartFilterSettings(malformed: true, original: raw);
      }
      final group = ChartFilterSettings.fromJson(item);
      if (group.malformed) {
        return ChartFilterSettings(malformed: true, original: raw);
      }
      groups.add(group);
    }
    return ChartFilterSettings(matchAny: raw['match_any'] as bool,
      rules: List.unmodifiable(rules), groups: List.unmodifiable(groups),);
  }

  Object? toJson() {
    if (malformed) return original;
    return {
      'match_any': matchAny,
      'rules': rules.map((rule) => rule.toJson()).toList(),
      if (groups.isNotEmpty)
        'groups': groups.map((group) => group.toJson()).toList(),
    };
  }

  bool isValidFor(List<FieldInfo> fields) => _isValidFor(fields, 0);

  bool _isValidFor(List<FieldInfo> fields, int depth) =>
      !malformed &&
      depth <= maxNestingDepth &&
      ruleCount <= maxRules &&
      groupCount <= maxGroups &&
      groups.length <= maxGroupsPerLevel &&
      (depth == 0 || hasConditions) &&
      rules.every((rule) => rule.isValidFor(fields)) &&
      groups.every((group) => group._isValidFor(fields, depth + 1));

  bool matches(Map<String, Object?> cells) {
    if (malformed) return false;
    final clauses = <bool>[
      for (final rule in rules) rule.matches(cells[rule.fieldId]),
      for (final group in groups) group.matches(cells),
    ];
    if (clauses.isEmpty) return true;
    return matchAny ? clauses.any((matches) => matches)
        : clauses.every((matches) => matches);
  }
}
