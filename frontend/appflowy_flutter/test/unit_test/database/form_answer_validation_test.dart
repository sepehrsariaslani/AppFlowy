import 'package:appflowy/plugins/database/forms/form_answer_validation.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('required text rejects whitespace without a mounted widget', () {
    for (final kind in FormTextAnswerKind.values) {
      expect(
        validateFormTextAnswer('  ', required: true, kind: kind),
        'databaseForm.requiredError',
      );
      expect(validateFormTextAnswer('', required: false, kind: kind), isNull);
    }
  });

  test('rejects non-finite numbers and malformed grouping', () {
    for (final value in ['NaN', 'Infinity', '-Infinity', '1e999', '1,23', '۱٬۲۳']) {
      expect(
        validateFormTextAnswer(value, required: true, kind: FormTextAnswerKind.number),
        'databaseForm.invalidNumber',
      );
    }
    for (final value in ['۱۲٬۳۴۵٫۶۷', '-1,234.50', '0']) {
      expect(
        validateFormTextAnswer(value, required: true, kind: FormTextAnswerKind.number),
        isNull,
      );
    }
    expect(normalizeFormNumber('۱۲٬۳۴۵٫۶۷'), '12345.67');
  });

  test('email and URL validation', () {
    expect(validateFormTextAnswer('invalid', required: false, kind: FormTextAnswerKind.email),
        'databaseForm.invalidEmail',);
    expect(validateFormTextAnswer('a@example.com', required: true, kind: FormTextAnswerKind.email), isNull);
    expect(validateFormTextAnswer('ftp://example.com', required: false, kind: FormTextAnswerKind.url),
        'databaseForm.invalidUrl',);
    expect(validateFormTextAnswer('example.com:443', required: true, kind: FormTextAnswerKind.url), isNull);
  });

  test('choice answer rejects missing, stale and excessive selections', () {
    const available = {'a', 'b'};
    expect(validateFormChoiceAnswer(selected: {}, available: available, required: true),
        'databaseForm.requiredError',);
    expect(validateFormChoiceAnswer(selected: {'deleted'}, available: available, required: false),
        'databaseForm.selectedOptionUnavailable',);
    expect(validateFormChoiceAnswer(selected: available, available: available, required: true, maxSelections: 1),
        'databaseForm.selectionLimitError',);
    expect(validateFormChoiceAnswer(selected: {'b'}, available: available, required: true, maxSelections: 1), isNull);
  });
}
