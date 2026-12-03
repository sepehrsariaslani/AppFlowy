import 'dart:convert';

const databaseFormMetadataKey = 'database_form';

/// Invalid or future metadata must not be interpreted as a new form.
Map<String, dynamic>? readDatabaseFormMetadata(String rawExtra) {
  final root = rawExtra.isEmpty ? <String, dynamic>{} : jsonDecode(rawExtra);
  if (root is! Map<String, dynamic>) {
    throw const FormatException('Invalid view metadata');
  }
  if (!root.containsKey(databaseFormMetadataKey)) return null;
  final form = root[databaseFormMetadataKey];
  if (form is! Map<String, dynamic>) {
    throw const FormatException('Invalid form metadata');
  }
  final version = form['version'];
  if (version != null && version != 1) {
    throw const FormatException('Unsupported form version');
  }
  final fields = form['fields'];
  if (fields is! List) {
    throw const FormatException('Invalid form fields');
  }
  final ids = <String>{};
  for (final field in fields) {
    if (field is! Map<String, dynamic> ||
        field['id'] is! String ||
        (field['id'] as String).isEmpty ||
        !ids.add(field['id'] as String)) {
      throw const FormatException('Invalid or duplicate question identifier');
    }
    for (final key in ['visible', 'required']) {
      if (field.containsKey(key) && field[key] is! bool) {
        throw const FormatException('Invalid question flag');
      }
    }
    final rules = field['conditions'];
    if (field.containsKey('conditions') && rules is! List) {
      throw const FormatException('Invalid condition list');
    }
    if (rules is List) {
      for (final rule in rules) {
        _validateRule(rule);
      }
    }
    if (field.containsKey('condition')) {
      _validateRule(field['condition']);
    }
    final operator = field['condition_operator'];
    if (operator != null && operator != 'and' && operator != 'or') {
      throw const FormatException('Invalid condition operator');
    }
  }
  return form;
}

void _validateRule(Object? rule) {
  if (rule is! Map<String, dynamic> ||
      rule['field_id'] is! String ||
      (rule['field_id'] as String).isEmpty ||
      rule['value'] is! String ||
      (rule['value'] as String).isEmpty) {
    throw const FormatException('Invalid form condition');
  }
}
