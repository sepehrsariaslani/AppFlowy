import 'package:appflowy/plugins/database/application/formula/formula_dependency_plan.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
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
          'Motion Motion',);
      expect(evaluate('startsWith("Notion", "Not")'), isTrue);
      expect(evaluate('endsWith("Notion", "ion")'), isTrue);
      expect(evaluate('date(parseDate("2024-01-03"))'), 3);
      expect(evaluate('date(dateAdd(parseDate("2024-01-03"), 2, "days"))'), 5);
      expect(evaluate('date(dateSubtract(parseDate("2024-01-03"), 2, "days"))'),
          1,);
    });

    test('method syntax uses the same ordinary function evaluator', () {
      expect(evaluate('"12".toNumber()'), 12);
      expect(evaluate('"Notion Notion".replaceAll("N", "M")'),
          'Motion Motion',);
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

    test('local property names bind to stable IDs and round trip', () {
      const fields = {'price-id': 'قیمت', 'count-id': 'تعداد'};
      const source = 'prop("قیمت") * prop("تعداد")';
      final bound = evaluator.bindPropertyNames(source, fields);
      expect(bound, 'prop("price-id") * prop("count-id")');
      expect(evaluator.displayPropertyNames(bound, fields), source);
      expect(
        evaluator.displayPropertyNames(bound, {
          'price-id': 'قیمت جدید',
          'count-id': 'تعداد',
        }),
        'prop("قیمت جدید") * prop("تعداد")',
      );
      expect(
        evaluator.evaluate(
          bound,
          propertyValue: (id) => {'price-id': 20, 'count-id': 3}[id],
        ),
        60,
      );
    });

    test('binding ignores string literals and related page references', () {
      const source = r'prop("Tasks").map(current.prop("remote")) + "prop(\"Tasks\")"';
      final bound = evaluator.bindPropertyNames(source, {'rel-id': 'Tasks'});
      expect(
        bound,
        r'prop("rel-id").map(current.prop("remote")) + "prop(\"Tasks\")"',
      );
      expect(evaluator.referencedFieldIds(bound), {'rel-id'});
    });

    test('quoted property names and ambiguous names are handled safely', () {
      const name = r'قیمت "ویژه" \ واحد';
      final source = 'prop(' +
          FormulaExpressionEvaluator.quotePropertyReference(name) +
          ')';
      expect(evaluator.bindPropertyNames(source, {'a': name}), 'prop("a")');
      expect(evaluator.displayPropertyNames('prop("a")', {'a': name}), source);
      expect(
        () => evaluator.bindPropertyNames('prop("قیمت")', {'a': 'قیمت', 'b': 'قیمت'}),
        throwsFormatException,
      );
      expect(
        () => evaluator.bindPropertyNames('prop("missing")', {'a': 'قیمت'}),
        throwsFormatException,
      );
      expect(
        evaluator.displayPropertyNames('prop("a")', {'a': 'قیمت', 'b': 'قیمت'}),
        'prop("a")',
      );
    });

    test('database number values remain numeric in expressions', () {
      expect(FormulaExpressionEvaluator.numberPropertyValue('۱۲٫۵'), 12.5);
      expect(FormulaExpressionEvaluator.numberPropertyValue(''), isNull);
      expect(FormulaExpressionEvaluator.numberPropertyValue('invalid'), isNull);
      expect(FormulaExpressionEvaluator.numberPropertyValue('0'), 0);
      expect(
        evaluator.evaluate(
          'prop("a") + prop("b")',
          propertyValue: (id) => FormulaExpressionEvaluator.numberPropertyValue(
            id == 'a' ? '20' : '3',
          ),
        ),
        23,
      );
    });

    test('dateBetween follows the documented signed argument order', () {
      expect(evaluate('dateBetween(parseDate("2024-01-03"), parseDate("2024-01-01"), "days")'), 2);
      expect(evaluate('dateBetween(parseDate("2024-01-01"), parseDate("2024-01-03"), "days")'), -2);
    });

    test('direct related page selectors request the referenced properties', () {
      for (final expression in [
        'prop("relation").first().prop("title")',
        'first(prop("relation")).prop("title")',
        'prop("relation").at(0).prop("title")',
        'at(prop("relation"), 0).prop("title")',
      ]) {
        expect(
          evaluator.relatedPropertyReferencesByRelation(expression),
          {'relation': {'title'}},
        );
        expect(evaluator.referencedFieldIds(expression), {'relation'});
      }
    });

    test('dependency plan provides page objects for direct relation access', () {
      final plan = FormulaDependencyPlan.build(
        rootId: 'formula',
        expression: 'prop("relation").first().id()',
        formulaForField: (_) => null,
        rollupForField: (_) => null,
        fieldType: (id) => id == 'relation' ? FieldType.Relation : null,
      );
      expect(plan.relatedReferences, {'relation': <String>{}});
      expect(
        plan.evaluate(
          rowId: 'current-page',
          values: {'relation': ['related-page']},
          relatedPages: {'relation': [related]},
        ),
        'related-page',
      );
    });

    test('rich formula text preserves independent styles and links', () {
      final result = evaluate(
        '"درآمد: " + style("100", "green", "b") + link("جزئیات", "https://example.com")',
      ) as FormulaRichText;
      expect(result.text, 'درآمد: 100جزئیات');
      expect(result.runs[0].styles, isEmpty);
      expect(result.runs[1].styles, {'green', 'b'});
      expect(result.runs[2].url, 'https://example.com');
      expect(FormulaExpressionEvaluator.displayValue(result), result.text);
    });

    test('style and unstyle support chained calls and selective removal', () {
      final result = evaluate(
        '"Notion".style("b", "u", "blue", "gray_background").unstyle("b")',
      ) as FormulaRichText;
      expect(result.runs.single.styles, {'u', 'blue', 'gray_background'});
      expect((evaluate('style("x", "red").style("blue")') as FormulaRichText)
          .runs.single.styles, {'blue'},);
      expect((evaluate('style("x", "b").unstyle()') as FormulaRichText)
          .runs.single.styles, isEmpty,);
      expect(evaluate('style("Notion", "b").length()'), 6);
      expect(evaluate('style("Notion", "b") == "Notion"'), isTrue);
      expect(() => evaluate('style("x", "invalid")'), throwsFormatException);
    });

    test('Notion block comments do not change formula results or dependencies', () {
      const source = '/* prop("ignored") */ prop("قیمت") + /* now() */ 2';
      final bound = evaluator.bindPropertyNames(source, {'price-id': 'قیمت'});
      expect(bound, '/* prop("ignored") */ prop("price-id") + /* now() */ 2');
      expect(evaluator.referencedFieldIds(bound), {'price-id'});
      expect(evaluator.isTimeDependent(bound), isFalse);
      expect(evaluator.evaluate(bound, propertyValue: (_) => 10), 12);
      expect(evaluate('"/* text */"'), '/* text */');
      expect(evaluator.isTimeDependent('"now()"'), isFalse);
      expect(evaluator.isTimeDependent('now()'), isTrue);
      expect(() => evaluate('1 /* unfinished'), throwsFormatException);
    });

    test('function and method calls use matching semantics', () {
      for (final (function, method, expected) in <(String, String, Object?)>[
        ('sum([1, 2, 3])', '[1, 2, 3].sum()', 6),
        ('includes([1, 2], 2)', '[1, 2].includes(2)', true),
        ('slice([1, 2, 3], 1)', '[1, 2, 3].slice(1)', [2, 3]),
        ('join(["a", "b"], ", ")', '["a", "b"].join(", ")', 'a, b'),
        ('substring("Notion", 0, 3)', '"Notion".substring(0, 3)', 'Not'),
        ('replaceAll("aba", "a", "x")', '"aba".replaceAll("a", "x")', 'xbx'),
        ('format(true)', 'true.format()', 'true'),
      ]) {
        expect(evaluate(function), expected);
        expect(evaluate(method), expected);
      }
    });

    test('formula string conversion is independent of localized cell text', () {
      expect(evaluate('format(true)'), 'true');
      expect(evaluate('format(false)'), 'false');
      expect(evaluate('format(0.123456789)'), '0.123456789');
      expect(evaluate('format([1, 2, 3])'), '1, 2, 3');
      expect(evaluate('"value: " + true'), 'value: true');
    });

    test('typed equality and list property access', () {
      expect(evaluate('[1, [2, 3]] == [1, [2, 3]]'), isTrue);
      expect(evaluate('[1, 2] == [2, 1]'), isFalse);
      expect(evaluate('[1, 2, 3].length'), 3);
      expect(evaluate('["a", "bb"].filter(current.length > 1)'), ['bb']);
      expect(evaluate('!([1, 2].includes(2))'), isFalse);
      expect(evaluate('!([1, 2].includes(3))'), isTrue);
    });

    test('incorrect function arity still reports an error', () {
      expect(() => evaluate('"12".toNumber(1)'), throwsFormatException);
      expect(() => evaluate('toNumber()'), throwsFormatException);
    });
  });
}
