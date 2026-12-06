import 'dart:math' as math;

double _compensatedSum(List<double> numbers, [double scale = 1]) {
  var sum = 0.0;
  var correction = 0.0;
  for (final value in numbers) {
    final term = value / scale;
    final next = sum + term;
    if (!next.isFinite) return next;
    correction += sum.abs() >= term.abs()
        ? (sum - next) + term
        : (term - next) + sum;
    sum = next;
  }
  return sum + correction;
}

double? finiteArithmeticSum(List<double> numbers) {
  final total = _compensatedSum(numbers);
  if (total.isFinite) return total;

  // Match the web power-of-two scaling when a partial sum overflows.
  final scale = math.pow(2, (numbers.length - 1).bitLength).toDouble();
  final result = _compensatedSum(numbers, scale) * scale;
  return result.isFinite ? result : null;
}

double finiteArithmeticMean(List<double> numbers) {
  final total = _compensatedSum(numbers);
  if (total.isFinite) return total / numbers.length;

  // The total can overflow even though the mean lies between its inputs.
  final scale = numbers.fold<double>(
    0.0,
    (largest, value) => math.max(largest, value.abs()),
  );
  final unitMean = _compensatedSum(numbers, scale) / numbers.length;
  return unitMean.clamp(-1.0, 1.0).toDouble() * scale;
}

double finiteMidpoint(double left, double right) {
  final sum = left + right;
  return sum.isFinite ? sum / 2 : left / 2 + right / 2;
}
