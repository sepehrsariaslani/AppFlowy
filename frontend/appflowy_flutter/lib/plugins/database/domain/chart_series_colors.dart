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

/// Accepts CSS-style hex or explicit RGB channels and returns canonical hex.
/// Alpha is intentionally omitted so custom series colors remain legible on
/// the chart surface and compatible with the legacy semantic palette.
String? normalizeChartCustomColor(Object? raw) {
  if (raw is! String || raw.length > 40) return null;
  final value = raw.trim();
  final hex = RegExp(r'^(?:#|0x)?([0-9a-fA-F]{6})$').firstMatch(value);
  if (hex != null) return '#${hex.group(1)!.toLowerCase()}';

  final shorthand = RegExp(r'^#?([0-9a-fA-F]{3})$').firstMatch(value);
  if (shorthand != null) {
    final digits = shorthand.group(1)!.toLowerCase();
    return '#${digits.split('').map((digit) => '$digit$digit').join()}';
  }

  final wrappedRgb = RegExp(r'^rgb\((.*)\)$', caseSensitive: false)
      .firstMatch(value);
  final channels = (wrappedRgb?.group(1) ?? value)
      .split(',')
      .map((channel) => int.tryParse(channel.trim()))
      .toList();
  if (channels.length != 3 || channels.any((channel) => channel == null)) {
    return null;
  }
  final rgb = channels.cast<int>();
  if (rgb.any((channel) => channel < 0 || channel > 255)) return null;
  final normalized = rgb
      .map((channel) => channel.toRadixString(16).padLeft(2, '0'))
      .join();
  return '#$normalized';
}

Map<String, String> parseCustomChartSeriesColors(Object? raw) {
  if (raw is! Map) return const {};
  final colors = <String, String>{};
  for (final entry in raw.entries) {
    if (entry.key is! String || (entry.key as String).isEmpty) continue;
    final normalized = normalizeChartCustomColor(entry.value);
    if (normalized == null) continue;
    colors[entry.key as String] = normalized;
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

Map<String, String> updateCustomChartSeriesColor({
  required Map<String, String> current,
  required Set<String> visibleSeriesKeys,
  required String seriesKey,
  required String? colorHex,
}) {
  if (seriesKey.isEmpty) return Map.unmodifiable(current);
  final normalized = colorHex == null
      ? null
      : normalizeChartCustomColor(colorHex);
  if (colorHex != null && normalized == null) return Map.unmodifiable(current);

  final next = Map<String, String>.of(current);
  if (normalized == null) {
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
  next[seriesKey] = normalized;
  return Map.unmodifiable(next);
}
