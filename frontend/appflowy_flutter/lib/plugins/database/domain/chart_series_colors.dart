import 'dart:convert';

const maxChartSeriesColorOverrides = 200;

enum DatabaseChartSeriesColor {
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

/// Keeps a color override attached to a metric field, independent of order.
String chartSeriesColorKey(String? fieldId) => jsonEncode([fieldId]);

/// Keeps a series override stable when one categorical field is split by a
/// second field's category.
String chartSubgroupSeriesColorKey(
  String? metricFieldId,
  String subgroupFieldId,
  String subgroupIdentity,
) =>
    jsonEncode([metricFieldId, subgroupFieldId, subgroupIdentity]);

Map<String, DatabaseChartSeriesColor> parseChartSeriesColors(Object? raw) {
  if (raw is! Map) return const {};
  final colors = <String, DatabaseChartSeriesColor>{};
  for (final entry in raw.entries) {
    if (entry.key is! String ||
        (entry.key as String).isEmpty ||
        entry.value is! String) {
      continue;
    }
    final color = DatabaseChartSeriesColor.values.firstWhere(
      (candidate) => candidate.name == entry.value,
      orElse: () => DatabaseChartSeriesColor.automatic,
    );
    if (color == DatabaseChartSeriesColor.automatic) continue;
    colors[entry.key as String] = color;
    if (colors.length == maxChartSeriesColorOverrides) break;
  }
  return Map.unmodifiable(colors);
}

Map<String, DatabaseChartSeriesColor> updateChartSeriesColor({
  required Map<String, DatabaseChartSeriesColor> current,
  required Set<String> visibleSeriesKeys,
  required String seriesKey,
  required DatabaseChartSeriesColor color,
}) {
  if (seriesKey.isEmpty) return Map.unmodifiable(current);
  final next = Map<String, DatabaseChartSeriesColor>.of(current);
  if (color == DatabaseChartSeriesColor.automatic) {
    next.remove(seriesKey);
    return Map.unmodifiable(next);
  }
  if (!next.containsKey(seriesKey) &&
      next.length >= maxChartSeriesColorOverrides) {
    final staleKey = next.keys.firstWhere(
      (candidate) => !visibleSeriesKeys.contains(candidate),
      orElse: () => '',
    );
    if (staleKey.isEmpty) return Map.unmodifiable(next);
    next.remove(staleKey);
  }
  next[seriesKey] = color;
  return Map.unmodifiable(next);
}
