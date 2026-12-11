enum SubItemInclude { all, parents, children }

/// Versioned, per-view parent relationships. Row IDs are real database IDs;
/// changing a parent never copies or deletes a row.
class SubItemTree {
  factory SubItemTree.empty() => SubItemTree._({}, enabled: false);

  factory SubItemTree.read(Map<dynamic, dynamic> extra) {
    final raw = extra[metadataKey];
    if (raw == null) return SubItemTree.empty();
    if (raw is! Map || raw['version'] != 1 || raw['parents'] is! Map ||
        (raw['enabled'] != null && raw['enabled'] is! bool)) {
      throw const FormatException('Unsupported sub-item metadata');
    }
    final parents = <String, String>{};
    for (final entry in (raw['parents'] as Map).entries) {
      final child = entry.key;
      final parent = entry.value;
      if (child is! String || parent is! String ||
          child.isEmpty || parent.isEmpty || child == parent) {
        throw const FormatException('Invalid sub-item relationship');
      }
      parents[child] = parent;
    }
    // Linear traversal: each node is validated once.
    final done = <String>{};
    for (final child in parents.keys) {
      final path = <String>{};
      String? cursor = child;
      while (cursor != null && !done.contains(cursor)) {
        if (!path.add(cursor)) {
          throw const FormatException('Cyclic sub-item relationships');
        }
        cursor = parents[cursor];
      }
      done.addAll(path);
    }
    return SubItemTree._(parents, enabled: raw['enabled'] as bool? ?? parents.isNotEmpty);
  }

  SubItemTree._(Map<String, String> parents, {required this.enabled})
      : parents = Map.unmodifiable(parents);

  static const metadataKey = 'databaseSubItemsV1';
  final Map<String, String> parents;
  final bool enabled;

  bool canMove(String child, String? parent) {
    if (child.isEmpty || parent == '' || child == parent) return false;
    String? cursor = parent;
    final seen = <String>{};
    while (cursor != null) {
      if (cursor == child || !seen.add(cursor)) return false;
      cursor = parents[cursor];
    }
    return true;
  }

  SubItemTree move(String child, String? parent) {
    if (!canMove(child, parent)) throw const FormatException('Invalid parent');
    final next = Map<String, String>.of(parents);
    if (parent == null) {
      next.remove(child);
    } else {
      next[child] = parent;
    }
    return SubItemTree._(next, enabled: true);
  }

  SubItemTree setEnabled(bool value) => SubItemTree._(parents, enabled: value);

  void write(Map<String, dynamic> extra) {
    final previous = extra[metadataKey];
    extra[metadataKey] = {
      if (previous is Map) ...Map<String, dynamic>.from(previous),
      'version': 1,
      'enabled': enabled,
      'parents': Map<String, String>.of(parents),
    };
  }

  Set<String> visibleBranches(Iterable<String> rowIds) {
    if (!enabled) {
      return {};
    }
    final visible = rowIds.toSet();
    return {
      for (final entry in parents.entries)
        if (visible.contains(entry.key) && visible.contains(entry.value))
          entry.value,
    };
  }

  /// A filtered-out or deleted parent does not hide its visible children.
  /// Projection never deletes stored relationships based on a filtered view.
  List<SubItemEntry> project(
    Iterable<String> rowIds,
    Set<String> collapsed, {
    bool flat = false,
    SubItemInclude include = SubItemInclude.all,
  }) {
    final order = rowIds.where((id) => id.isNotEmpty).toSet().toList();
    if (!enabled) return order.map((id) => SubItemEntry(id, 0, 0)).toList();
    if (flat) {
      final counts = <String, int>{};
      final visible = order.toSet();
      if (include == SubItemInclude.parents) {
        for (final id in order) {
          final parent = parents[id];
          if (parent != null && visible.contains(parent)) {
            counts[parent] = (counts[parent] ?? 0) + 1;
          }
        }
      }
      return [
        for (final id in order)
          if (include == SubItemInclude.all ||
              parents.containsKey(id) == (include == SubItemInclude.children))
            SubItemEntry(id, 0, counts[id] ?? 0),
      ];
    }
    final visible = order.toSet();
    final children = <String, List<String>>{};
    final roots = <String>[];
    for (final id in order) {
      final parent = parents[id];
      if (parent == null || !visible.contains(parent)) {
        roots.add(id);
      } else {
        (children[parent] ??= []).add(id);
      }
    }
    final entries = <SubItemEntry>[];
    final stack = roots.reversed.map((id) => (id, 0)).toList();
    while (stack.isNotEmpty) {
      final (id, depth) = stack.removeLast();
      final descendants = children[id] ?? const <String>[];
      entries.add(SubItemEntry(id, depth, descendants.length));
      if (!collapsed.contains(id)) {
        stack.addAll(descendants.reversed.map((child) => (child, depth + 1)));
      }
    }
    return entries;
  }
}

class SubItemEntry {
  const SubItemEntry(this.id, this.depth, this.childCount);
  final String id;
  final int depth;
  final int childCount;
}
