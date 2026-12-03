import 'package:appflowy/plugins/database/forms/form_submission_schema_guard.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('question schema is captured independently of mutable field objects', () {
    final field = FieldPB(id: 'question', name: 'Question', fieldType: FieldType.RichText);
    final guard = FormSubmissionSchemaGuard(viewId: 'view', fields: [field]);
    expect(guard.matches([FieldPB.fromBuffer(field.writeToBuffer())]), isTrue);
    field.name = 'Changed';
    expect(guard.matches([field]), isFalse);
  });

  test('deleted and retyped questions fail while unrelated additions pass', () {
    final field = FieldPB(id: 'question', name: 'Question', fieldType: FieldType.RichText);
    final guard = FormSubmissionSchemaGuard(viewId: 'view', fields: [field]);
    expect(guard.matches([]), isFalse);
    expect(guard.matches([field, FieldPB(id: 'unrelated')]), isTrue);
    expect(guard.matches([FieldPB.fromBuffer(field.writeToBuffer())..fieldType = FieldType.Number]), isFalse);
  });
}
