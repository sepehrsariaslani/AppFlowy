import 'dart:convert';
import 'dart:io';

import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:easy_localization/src/localization.dart';
import 'package:easy_localization/src/translations.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const evaluator = FormulaExpressionEvaluator();

  void load(String language) {
    final json = jsonDecode(
      File('assets/translations/$language.json').readAsStringSync(),
    ) as Map<String, dynamic>;
    Localization.load(Locale(language == 'fa' ? 'fa' : 'en'),
        translations: Translations(json),);
  }

  Object? evaluate(String expression) =>
      evaluator.evaluate(expression, propertyValue: (_) => null);

  for (final language in ['en-US', 'fa']) {
    test('formula errors use $language resources and substitute names', () {
      load(language);
      final messages = jsonDecode(
        File('assets/translations/$language.json').readAsStringSync(),
      )['databaseFormulaError'] as Map<String, dynamic>;
      expect(
          () => evaluate(''),
          throwsA(isA<FormatException>().having(
              (e) => e.message, 'message', messages['emptyExpression'],),),);
      expect(
        () => evaluator.bindPropertyNames('prop("Missing")', {}),
        throwsA(isA<FormatException>().having(
            (e) => e.message,
            'message',
            (messages['propertyMissing'] as String)
                .replaceAll('{property}', 'Missing'),),),
      );
      expect(
        () => evaluate('unknownIdentifier'),
        throwsA(isA<FormatException>().having(
            (e) => e.message,
            'message',
            (messages['unknownIdentifier'] as String)
                .replaceAll('{identifier}', 'unknownIdentifier'),),),
      );
      expect(
        () => evaluate('missingFunction()'),
        throwsA(isA<FormatException>().having(
            (e) => e.message,
            'message',
            (messages['unsupportedFunction'] as String)
                .replaceAll('{function}', 'missingFunction'),),),
      );
    });
  }

  test('newer formula link and ISO-date behavior is preserved', () {
    load('en-US');
    expect(formulaLinkUri('javascript:alert(1)'), isNull);
    expect(formulaLinkUri('https://example.com')?.host, 'example.com');
    expect(evaluate('parseDate("2024-02-31")'), isNull);
    expect(evaluate('toNumber("not a number")'), isNull);
  });
}
