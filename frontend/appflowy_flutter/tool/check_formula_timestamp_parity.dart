import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';

void main() {
  const evaluator = FormulaExpressionEvaluator();

  Object? evaluate(String source) => evaluator.evaluate(
        source,
        propertyValue: (_) => null,
      );

  check('matches the web minute boundary before and after the Unix epoch', () {
    expect(evaluate('timestamp(fromTimestamp(1689024959999))'), 1689024900000);
    expect(evaluate('timestamp(fromTimestamp(1000))'), 0);
    expect(evaluate('timestamp(fromTimestamp(-1))'), -60000);
    expect(evaluate('timestamp(fromTimestamp(-60001))'), -120000);
  });

  check('does not jump to the other occurrence of a repeated local hour', () {
    final instant = DateTime.utc(2024, 11, 3, 6, 30, 59, 999);
    final minute = DateTime.utc(2024, 11, 3, 6, 30);

    expect(
      evaluate('timestamp(fromTimestamp(${instant.millisecondsSinceEpoch}))'),
      minute.millisecondsSinceEpoch,
    );
  });

  check('keeps missing values and out-of-range timestamps empty', () {
    expect(evaluate('fromTimestamp(prop("missing"))'), null);
    expect(evaluate('timestamp(fromTimestamp(prop("missing")))'), null);
    expect(evaluate('fromTimestamp(8640000000000001)'), null);
    expect(evaluate('fromTimestamp(-8640000000000001)'), null);
    expect(evaluate('timestamp(fromTimestamp(8640000000000001))'), null);
  });
}

void expect(Object? actual, Object? expected) {
  if (actual != expected) throw StateError('Expected $expected, got $actual');
}

void check(String description, void Function() verify) {
  verify();
  print('PASS: $description');
}
