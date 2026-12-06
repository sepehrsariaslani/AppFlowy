import 'package:appflowy/plugins/database/application/formula/rollup_definition.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_numeric_aggregation.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('matches Web cancellation without losing a small related amount', () {
    final values = <double>[1e16, 1, -1e16];
    expect(calculateNumericRollup(RollupAggregation.sum, values), 1);
    expect(calculateNumericRollup(RollupAggregation.average, values), closeTo(1 / 3, 1e-14));
    expect(values, [1e16, 1, -1e16]);
  });

  test('large finite mean and median survive intermediate overflow, unlike true overflow', () {
    const values = <double>[1e308, 1e308];
    expect(calculateNumericRollup(RollupAggregation.average, values), 1e308);
    expect(calculateNumericRollup(RollupAggregation.median, values), 1e308);
    expect(calculateNumericRollup(RollupAggregation.sum, values), isNull);
  });

  test('keeps absent values blank and ordinary median and range unchanged', () {
    expect(calculateNumericRollup(RollupAggregation.average, []), isNull);
    expect(calculateNumericRollup(RollupAggregation.median, [9, 1, 2]), 2);
    expect(calculateNumericRollup(RollupAggregation.range, [9, 1, 2]), 8);
  });
}
