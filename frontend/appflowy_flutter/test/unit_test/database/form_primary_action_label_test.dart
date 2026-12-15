import 'package:appflowy/plugins/database/forms/presentation/form_primary_action_label.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  String label({bool editing = false, bool preview = false, String text = ''}) =>
      databaseFormPrimaryActionLabel(
        isEditing: editing,
        isPreview: preview,
        authoredLabel: text,
        localized: (key) => key,
      );

  test('labels only the uncustomized preview as a test response', () {
    expect(
      label(editing: true, preview: true, text: ' '),
      'databaseForm.checkPreviewAnswer',
    );
    expect(label(preview: true, text: '  ثبت نام  '), 'ثبت نام');
    expect(label(text: '  ثبت نام  '), 'ثبت نام');
    expect(label(), 'databaseForm.submit');
    expect(label(editing: true, text: '  ثبت نام  '), 'databaseForm.saveForm');
  });
}
