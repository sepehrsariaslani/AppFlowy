import 'dart:convert';

/// Per-view grouping for computed properties. It is separate from the native
/// group setting because the pinned Rust group pipeline only reads stored
/// field cells.
class ComputedGroupMetadata {
  const ComputedGroupMetadata({
    required this.fieldId,
    required this.collapsedGroupIds,
  });

  static const key = 'databaseComputedGrouping';
  static const version = 1;

  final String? fieldId;
  final Set<String> collapsedGroupIds;

  static ComputedGroupMetadata read(String rawExtra) {
    if (rawExtra.isEmpty) {
      return const ComputedGroupMetadata(
        fieldId: null,
        collapsedGroupIds: <String>{},
      );
    }
    final root = jsonDecode(rawExtra);
    if (root is! Map) throw const FormatException('Invalid view metadata');
    return readExtra(Map<String, dynamic>.from(root));
  }

  static ComputedGroupMetadata readExtra(Map<String, dynamic> extra) =>
      _readValue(extra[key]);

  static ComputedGroupMetadata _readValue(Object? raw) {
    if (raw == null) {
      return const ComputedGroupMetadata(
        fieldId: null,
        collapsedGroupIds: <String>{},
      );
    }
    if (raw is! Map || raw['version'] is! int || raw['version'] != version) {
      throw const FormatException('Unsupported computed grouping metadata');
    }
    final fieldId = raw['fieldId'];
    if (fieldId != null && (fieldId is! String || fieldId.isEmpty)) {
      throw const FormatException('Invalid computed grouping field');
    }
    final rawCollapsed = raw['collapsedGroupIds'];
    if (rawCollapsed is! List) {
      throw const FormatException('Invalid collapsed computed groups');
    }
    final collapsed = <String>{};
    for (final id in rawCollapsed) {
      if (id is! String || id.isEmpty || !collapsed.add(id)) {
        throw const FormatException('Invalid collapsed computed group id');
      }
      if (fieldId == null ||
          !RegExp('^${RegExp.escape(fieldId)}:[0-9a-f]{16}\$').hasMatch(id)) {
        throw const FormatException('Invalid collapsed computed group id');
      }
    }
    if (fieldId == null && collapsed.isNotEmpty) {
      throw const FormatException('Collapsed groups require a grouping field');
    }
    return ComputedGroupMetadata(
      fieldId: fieldId as String?,
      collapsedGroupIds: Set.unmodifiable(collapsed),
    );
  }

  static void write(
    Map<String, dynamic> extra, {
    required String? fieldId,
    required Set<String> collapsedGroupIds,
  }) {
    if (fieldId != null && fieldId.isEmpty) {
      throw const FormatException('Invalid computed grouping field');
    }
    if (fieldId == null && collapsedGroupIds.isNotEmpty) {
      throw const FormatException('Collapsed groups require a grouping field');
    }
    final current = extra[key];
    if (current != null) _readValue(current);
    final value = {
      'version': version,
      'fieldId': fieldId,
      'collapsedGroupIds': collapsedGroupIds.toList()..sort(),
    };
    _readValue(value);
    extra[key] = value;
  }
}
