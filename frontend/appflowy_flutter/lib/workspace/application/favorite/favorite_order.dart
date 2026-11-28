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

  static List<T>? reorder<T>(List<T> values, int oldIndex, int newIndex) {
    if (oldIndex < 0 || oldIndex >= values.length ||
        newIndex < 0 || newIndex > values.length) return null;
    final adjusted = newIndex > oldIndex ? newIndex - 1 : newIndex;
    if (adjusted == oldIndex) return null;
    final copy = List<T>.of(values);
    copy.insert(adjusted, copy.removeAt(oldIndex));
    return copy;
  }
}
