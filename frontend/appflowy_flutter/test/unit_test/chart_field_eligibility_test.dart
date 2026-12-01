import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/domain/chart_field_eligibility.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('unreadable metadata protects RichText from chart field selection', () {
    for (final rawExtra in [
      'not-json',
      '{"databaseComputedFieldsVersion":2}',
    ]) {
      final metadata = ComputedFieldMetadata.readViewExtra(rawExtra);
      expect(metadata.mustProtectRichText, isTrue, reason: rawExtra);
      expect(
        isChartFieldSelectable(
          fieldType: FieldType.RichText,
          isComputed: false,
          protectRichText: metadata.mustProtectRichText,
        ),
        isFalse,
        reason: rawExtra,
      );
      expect(
        isChartFieldSelectable(
          fieldType: FieldType.Number,
          isComputed: false,
          protectRichText: metadata.mustProtectRichText,
        ),
        isTrue,
        reason: rawExtra,
      );
    }
  });

  test('known computed fields remain hidden', () {
    expect(
      isChartFieldSelectable(
        fieldType: FieldType.Number,
        isComputed: true,
        protectRichText: false,
      ),
      isFalse,
    );
  });
}
