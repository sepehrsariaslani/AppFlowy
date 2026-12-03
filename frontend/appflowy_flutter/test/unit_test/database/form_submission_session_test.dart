import 'package:appflowy/plugins/database/forms/form_submission_session.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('submission is bound to account and workspace', () {
    const session = FormSubmissionSession('123', 'workspace');
    expect(session.matches(const FormSubmissionSession('123', 'workspace')), isTrue);
    expect(session.matches(const FormSubmissionSession('456', 'workspace')), isFalse);
    expect(session.matches(const FormSubmissionSession('123', 'other')), isFalse);
    expect(session.matches(null), isFalse);
  });
}
