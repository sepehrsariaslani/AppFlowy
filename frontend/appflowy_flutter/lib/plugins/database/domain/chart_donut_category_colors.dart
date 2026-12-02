import 'dart:convert';

const maxDonutCategoryColorOverrides = 100;

enum DatabaseChartDonutCategoryColor {
  automatic,
  primary,
  secondary,
  tertiary,
  purple,
  pink,
  lightPink,
  orange,
  yellow,
  lime,
  green,
  aqua,
  blue,
}

/// Keeps an override attached to a source field and stable category identity.
String donutCategoryColorKey(String fieldId, String categoryIdentity) =>
    jsonEncode([fieldId, categoryIdentity]);

Map<String, DatabaseChartDonutCategoryColor> parseDonutCategoryColors(
  Object? raw,
) {
  if (raw is! Map) return const {};
  final colors = <String, DatabaseChartDonutCategoryColor>{};
  for (final entry in raw.entries) {
    if (entry.key is! String ||
        (entry.key as String).isEmpty ||
        entry.value is! String) {
      continue;
    }
    final color = DatabaseChartDonutCategoryColor.values.firstWhere(
      (candidate) => candidate.name == entry.value,
      orElse: () => DatabaseChartDonutCategoryColor.automatic,
    );
    if (color == DatabaseChartDonutCategoryColor.automatic) continue;
    colors[entry.key as String] = color;
    if (colors.length == maxDonutCategoryColorOverrides) break;
  }
  return Map.unmodifiable(colors);
}

Map<String, DatabaseChartDonutCategoryColor> updateDonutCategoryColor({
  required Map<String, DatabaseChartDonutCategoryColor> current,
  required Set<String> visibleCategoryKeys,
  required String categoryKey,
  required DatabaseChartDonutCategoryColor color,
}) {
  if (categoryKey.isEmpty) return Map.unmodifiable(current);
  final next = Map<String, DatabaseChartDonutCategoryColor>.of(current);
  if (color == DatabaseChartDonutCategoryColor.automatic) {
    next.remove(categoryKey);
    return Map.unmodifiable(next);
  }
  if (!next.containsKey(categoryKey) &&
      next.length >= maxDonutCategoryColorOverrides) {
    final staleKey = next.keys.firstWhere(
      (candidate) => !visibleCategoryKeys.contains(candidate),
      orElse: () => '',
    );
    if (staleKey.isEmpty) return Map.unmodifiable(next);
    next.remove(staleKey);
  }
  next[categoryKey] = color;
  return Map.unmodifiable(next);
}
