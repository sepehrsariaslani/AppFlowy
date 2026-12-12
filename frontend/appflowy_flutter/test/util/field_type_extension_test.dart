import 'package:appflowy/util/field_type_extension.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:fixnum/fixnum.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('FieldPBTypeSupport', () {
    test('recognizes field IDs implemented by the native enum', () {
      for (final fieldType in FieldType.values) {
        final field = FieldPB(
          fieldType: fieldType,
          rawFieldType: Int64(fieldType.value),
        );

        expect(field.hasSupportedNativeType, isTrue);
      }
    });

    test('does not classify an unknown ID as RichText', () {
      final field = FieldPB(
        fieldType: FieldType.RichText,
        rawFieldType: Int64(15),
      );

      expect(field.hasSupportedNativeType, isFalse);
    });
  });
}
