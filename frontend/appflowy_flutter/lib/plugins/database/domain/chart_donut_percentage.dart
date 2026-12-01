double chartDonutTotal(Iterable<double?> values) => values
    .whereType<double>()
    .fold(0.0, (total, value) => total + (value > 0 ? value : 0));

double? chartDonutShare(double? value, double total) {
  if (value == null ||
      !value.isFinite ||
      value < 0 ||
      total <= 0 ||
      !total.isFinite) {
    return null;
  }
  return value / total;
}

bool chartDonutLabelFits({
  required double sweepRadians,
  required double radius,
  required double ringThickness,
  required double labelWidth,
  required double labelHeight,
}) {
  final dimensions = [
    sweepRadians,
    radius,
    ringThickness,
    labelWidth,
    labelHeight,
  ];
  if (dimensions.any((value) => !value.isFinite || value < 0)) return false;
  return sweepRadians > 0 &&
      radius > 0 &&
      ringThickness >= labelHeight + 4 &&
      sweepRadians * radius >= labelWidth + 8;
}

double? chartDonutLabelFontSize({
  required double sweepRadians,
  required double radius,
  required double ringThickness,
  required double labelWidthAtMaxFontSize,
  required double labelHeightAtMaxFontSize,
  double maxFontSize = 10,
  double minFontSize = 8,
}) {
  if (!maxFontSize.isFinite ||
      !minFontSize.isFinite ||
      maxFontSize <= 0 ||
      minFontSize <= 0 ||
      minFontSize > maxFontSize ||
      !labelWidthAtMaxFontSize.isFinite ||
      !labelHeightAtMaxFontSize.isFinite ||
      labelWidthAtMaxFontSize < 0 ||
      labelHeightAtMaxFontSize < 0) {
    return null;
  }

  for (var fontSize = maxFontSize; fontSize >= minFontSize; fontSize -= .5) {
    final scale = fontSize / maxFontSize;
    if (chartDonutLabelFits(
      sweepRadians: sweepRadians,
      radius: radius,
      ringThickness: ringThickness,
      labelWidth: labelWidthAtMaxFontSize * scale,
      labelHeight: labelHeightAtMaxFontSize * scale,
    )) {
      return fontSize;
    }
  }
  return null;
}
