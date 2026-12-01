import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const evaluator = FormulaExpressionEvaluator();
  const related = FormulaPageReference(
    id: 'related-page',
    properties: {'title': 'Task'},
    primaryFieldId: 'title',
  );

  Object? evaluate(String expression) => evaluator.evaluate(
        expression,
        propertyValue: (fieldId) =>
            fieldId == 'relation' ? [related] : null,
        pageId: 'current-page',
      );

  group('Notion formula syntax compatibility', () {
    test('camelCase function names resolve consistently', () {
      expect(evaluate('toNumber("12")'), 12);
      expect(evaluate('replaceAll("Notion Notion", "N", "M")'),
          'Motion Motion');
      expect(evaluate('startsWith("Notion", "Not")'), isTrue);
      expect(evaluate('endsWith("Notion", "ion")'), isTrue);
      expect(evaluate('date(parseDate("2024-01-03"))'), 3);
      expect(evaluate('date(dateAdd(parseDate("2024-01-03"), 2, "days"))'), 5);
      expect(evaluate('date(dateSubtract(parseDate("2024-01-03"), 2, "days"))'),
          1);
    });

    test('method syntax uses the same ordinary function evaluator', () {
      expect(evaluate('"12".toNumber()'), 12);
      expect(evaluate('"Notion Notion".replaceAll("N", "M")'),
          'Motion Motion');
      expect(evaluate('"Notion".contains("ot")'), isTrue);
      expect(evaluate('[1, 2, 3].sum()'), 6);
      expect(evaluate('[1, 2, 3].map(current * 2).sum()'), 12);
      expect(evaluate('12.345.round(2)'), closeTo(12.35, 0.00001));
      expect(evaluate('parseDate("2024-01-03").dateAdd(2, "days").date()'), 5);
    });

    test('id supports current and related page references', () {
      expect(evaluate('id()'), 'current-page');
      expect(evaluate('id(prop("relation").first())'), 'related-page');
      expect(evaluate('prop("relation").first().id()'), 'related-page');
      expect(() => evaluate('id("not-a-page")'), throwsFormatException);
    });

    test('incorrect function arity still reports an error', () {
      expect(() => evaluate('"12".toNumber(1)'), throwsFormatException);
      expect(() => evaluate('toNumber()'), throwsFormatException);
    });
  });
}
