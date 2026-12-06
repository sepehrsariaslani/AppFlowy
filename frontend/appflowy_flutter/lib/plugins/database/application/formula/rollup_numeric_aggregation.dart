import 'finite_aggregates.dart';
import 'rollup_definition.dart';

/// Aggregates already validated, finite values from the authorized related rows.
/// The caller maps a non-finite result to the existing localized error.
double? calculateNumericRollup(RollupAggregation aggregation, List<double> numbers) {
  if (numbers.isEmpty) return null;
  if (aggregation == RollupAggregation.sum) return finiteArithmeticSum(numbers);
  if (aggregation == RollupAggregation.average) return finiteArithmeticMean(numbers);

  final sorted = [...numbers]..sort();
  final middle = sorted.length ~/ 2;
  return switch (aggregation) {
    RollupAggregation.median => sorted.length.isOdd
        ? sorted[middle]
        : finiteMidpoint(sorted[middle - 1], sorted[middle]),
    RollupAggregation.minimum => sorted.first,
    RollupAggregation.maximum => sorted.last,
    RollupAggregation.range => sorted.last - sorted.first,
    _ => null,
  };
}
