import 'dart:math' as math;

/// Normalize missing, invalid and legacy ratios without modifying the document.
List<double> normalizedColumnRatios(Iterable<Object?> values) {
  final raw = values.toList(growable: false);
  if (raw.isEmpty) return [];
  final weights = raw.map((value) {
    final ratio = value is num ? value.toDouble() : double.nan;
    return ratio.isFinite && ratio > 0 && ratio <= 1
        ? ratio : 1.0 / raw.length;
  }).toList(growable: false);
  final total = weights.fold(0.0, (sum, ratio) => sum + ratio);
  return weights.map((ratio) => ratio / total).toList(growable: false);
}

/// Resize the pair sharing one boundary. No other column moves.
/// The sum remains constant; the minimum adapts to narrow viewports.
List<double> resizeColumnPair(
  List<double> ratios, int index, double deltaPixels, double availableWidth,
) {
  if (index < 0 || index + 1 >= ratios.length ||
      !availableWidth.isFinite || availableWidth <= 0 ||
      !deltaPixels.isFinite) {
    return List.of(ratios);
  }
  final next = List<double>.of(ratios);
  final pair = ratios[index] + ratios[index + 1];
  if (!pair.isFinite || pair <= 0) return next;
  final minimum = math.min(
    pair / 2,
    math.min(.1, 128 / availableWidth),
  );
  next[index] = (ratios[index] + deltaPixels / availableWidth)
      .clamp(minimum, pair - minimum).toDouble();
  next[index + 1] = pair - next[index];
  return next;
}
