import 'dart:convert';

const rowPageLayoutKey = 'appflowy_row_page_layout_v1';

enum RowPageStructure { simple, tabbed }

class RowPagePropertyGroup {
  const RowPagePropertyGroup({required this.id, required this.name, this.fields = const []});
  final String id;
  final String name;
  final List<String> fields;
  Map<String, Object?> toJson() => {'id': id, 'name': name, 'fields': fields};
}

/// Stored on the database's default view, not on individual rows or linked views.
class RowPageLayout {
  factory RowPageLayout.fromExtra(String raw) {
    final extra = raw.isEmpty ? <String, dynamic>{} : jsonDecode(raw);
    if (extra is! Map) throw const FormatException('Invalid view metadata');
    return RowPageLayout.fromJson(extra[rowPageLayoutKey]);
  }

  factory RowPageLayout.fromJson(Object? raw) {
    if (raw == null) return const RowPageLayout();
    if (raw is! Map || raw['version'] != 1) throw const FormatException('Unsupported page layout');
    final used = <String>{};
    List<String> ids(Object? value) => value is List
        ? value.whereType<String>().where((id) => id.isNotEmpty && used.add(id)).toList()
        : [];
    final pinned = ids(raw['pinned']);
    final details = ids(raw['details']);
    final groups = <RowPagePropertyGroup>[];
    final seen = <String>{};
    if (raw['groups'] is List) {
      for (final item in raw['groups'] as List) {
        if (item is! Map || item['id'] is! String || item['name'] is! String ||
            !seen.add(item['id'] as String)) {
          continue;
        }
        groups.add(RowPagePropertyGroup(id: item['id'] as String,
          name: item['name'] as String, fields: ids(item['fields']),),);
      }
    }
    return RowPageLayout(
      structure: raw['structure'] == 'tabbed' ? RowPageStructure.tabbed : RowPageStructure.simple,
      pinned: pinned, details: details, groups: groups, discussions: raw['discussions'] != false, fullWidth: raw['full_width'] == true,
    );
  }

  const RowPageLayout({this.structure = RowPageStructure.simple,
    this.pinned = const [], this.details = const [], this.groups = const [],
    this.discussions = true, this.fullWidth = false,});
  final RowPageStructure structure;
  final List<String> pinned;
  final List<String> details;
  final List<RowPagePropertyGroup> groups;
  final bool discussions;
  final bool fullWidth;

  Set<String> get assigned => {...pinned, ...details, for (final group in groups) ...group.fields};
  bool get isDefault => structure == RowPageStructure.simple && assigned.isEmpty && groups.isEmpty && discussions && !fullWidth;
  Map<String, Object?> toJson() => {'version': 1, 'structure': structure.name,
    'pinned': pinned, 'details': details, 'groups': groups.map((group) => group.toJson()).toList(),
    'discussions': discussions, 'full_width': fullWidth,};

  RowPageLayout copyWith({RowPageStructure? structure, List<String>? pinned,
    List<String>? details, List<RowPagePropertyGroup>? groups, bool? discussions, bool? fullWidth,}) =>
      RowPageLayout(structure: structure ?? this.structure, pinned: pinned ?? this.pinned,
        details: details ?? this.details, groups: groups ?? this.groups,
        discussions: discussions ?? this.discussions, fullWidth: fullWidth ?? this.fullWidth,);

  /// A property can occupy exactly one region. Unassigned properties remain visible.
  RowPageLayout place(String fieldId, String region) {
    final nextPinned = pinned.where((id) => id != fieldId).toList();
    final nextDetails = details.where((id) => id != fieldId).toList();
    final nextGroups = [for (final group in groups) RowPagePropertyGroup(
      id: group.id, name: group.name, fields: [
        ...group.fields.where((id) => id != fieldId),
        if (region == group.id) fieldId,
      ],),];
    if (region == 'pinned') nextPinned.add(fieldId);
    if (region == 'details') nextDetails.add(fieldId);
    return copyWith(pinned: nextPinned, details: nextDetails, groups: nextGroups);
  }
}
