import 'package:appflowy/plugins/database/widgets/cell_editor/local_ai_autofill_dialog.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('autofill accepts bounded plain text and rejects empty or NUL output', () {
    expect(isValidLocalAiAutofillOutput('سلام'), isTrue);
    expect(isValidLocalAiAutofillOutput('  '), isFalse);
    expect(isValidLocalAiAutofillOutput(String.fromCharCode(0)), isFalse);
    expect(isValidLocalAiAutofillOutput(List.filled(4001, 'الف').join()), isFalse);
  });
}
