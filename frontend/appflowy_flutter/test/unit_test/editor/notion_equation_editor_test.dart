import 'package:appflowy/plugins/document/presentation/editor_plugins/math_equation/notion_equation_editor.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('validates actual TeX parser and rejects empty input', () {
    expect(isValidNotionEquation(r'\frac{1}{2}'), isTrue);
    expect(isValidNotionEquation('E = mc^2'), isTrue);
    expect(isValidNotionEquation(r'\frac{1}{'), isFalse);
    expect(isValidNotionEquation('   '), isFalse);
  });

  testWidgets('invalid source disables save; valid source is submitted unchanged',
      (tester) async {
    String? submitted;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Directionality(
            textDirection: TextDirection.rtl,
            child: Center(
              child: SizedBox(
                width: 320,
                child: NotionEquationEditor(
                  initialText: '',
                  onSubmit: (value) => submitted = value,
                ),
              ),
            ),
          ),
        ),
      ),
    );
    final field = find.byType(TextFormField);
    final button = find.byType(FilledButton);
    expect(tester.widget<FilledButton>(button).onPressed, isNull);
    await tester.enterText(field, r'\frac{1}{');
    await tester.pump();
    expect(tester.widget<FilledButton>(button).onPressed, isNull);
    await tester.enterText(field, r'\frac{1}{2}');
    await tester.pump();
    expect(find.byType(NotionEquationPreview), findsOneWidget);
    await tester.tap(button);
    expect(submitted, r'\frac{1}{2}');
  });
}
