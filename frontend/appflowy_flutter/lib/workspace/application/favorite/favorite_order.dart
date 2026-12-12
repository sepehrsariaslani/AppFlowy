import 'dart:convert';

class FavoriteOrder {
  static List<String> decode(String? raw) {
    if (raw == null) return [];
    try {
      final value = jsonDecode(raw);
      if (value is List) return value.whereType<String>().toSet().toList();
    } on FormatException {
      return [];
    }
    return [];
  }

  static List<T> sort<T>(List<T> values, List<String> order, String Function(T) id) {
    final byId = {for (final value in values) id(value): value};
    final result = <T>[];
    for (final key in order) {
      final value = byId.remove(key);
      if (value != null) result.add(value);
    }
    result.addAll(byId.values);
    return result;
  }

  /// Converts a drag in a filtered list into a move in the full list.
  /// Hidden pages keep their relative order; no page is removed.
  static (int, int)? filteredMove<T>(
    List<T> all,
    List<T> visible,
    int oldIndex,
    int newIndex,
    String Function(T) id,
  ) {
    final moved = reorder(visible, oldIndex, newIndex);
    if (moved == null) return null;
    final allIds = all.map(id).toList();
    final visibleIds = visible.map(id).toList();
    if (allIds.toSet().length != allIds.length ||
        visibleIds.toSet().length != visibleIds.length) {
      return null;
    }
    final visibleSet = visibleIds.toSet();
    final projected = allIds.where(visibleSet.contains).toList();
    if (projected.length != visibleIds.length) return null;
    for (var i = 0; i < projected.length; i++) {
      if (projected[i] != visibleIds[i]) return null;
    }
    final movingId = visibleIds[oldIndex];
    final from = allIds.indexOf(movingId);
    final target = moved.map(id).toList().indexOf(movingId);
    if (target > oldIndex) {
      final anchor = allIds.indexOf(visibleIds[target]);
      return (from, anchor + 1);
    }
    final anchor = allIds.indexOf(visibleIds[target]);
    return (from, anchor);
  }

  static List<T>? reorder<T>(List<T> values, int oldIndex, int newIndex) {
    if (oldIndex < 0 || oldIndex >= values.length ||
        newIndex < 0 || newIndex > values.length) {
      return null;
    }
    final adjusted = newIndex > oldIndex ? newIndex - 1 : newIndex;
    if (adjusted == oldIndex) return null;
    final copy = List<T>.of(values);
    copy.insert(adjusted, copy.removeAt(oldIndex));
    return copy;
  }
}
