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
