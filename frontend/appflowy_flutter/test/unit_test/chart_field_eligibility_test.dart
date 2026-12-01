import 'package:appflowy/plugins/database/domain/chart_field_eligibility.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('unreadable metadata protects RichText without hiding native fields', () {
    expect(
      isChartFieldSelectable(
        fieldType: FieldType.RichText,
        isComputed: false,
        protectRichText: true,
      ),
      isFalse,
    );
    expect(
      isChartFieldSelectable(
        fieldType: FieldType.Number,
        isComputed: false,
        protectRichText: true,
      ),
      isTrue,
    );
  });

  test('known computed fields and dashboard computed source fields stay hidden', () {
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
