import 'package:appflowy/plugins/database/domain/bulk_cell_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('checkbox matches native Yes/No wire format', () {
    expect(BulkCellValues.encode(FieldType.Checkbox, '', checked: true), 'Yes');
    expect(BulkCellValues.encode(FieldType.Checkbox, ''), 'No');
  });
  test('numbers normalize Persian digits and reject nonfinite values', () {
    expect(BulkCellValues.encode(FieldType.Number, '-۱۲٫۵'), '-12.5');
    expect(BulkCellValues.encode(FieldType.Number, 'NaN'), isNull);
    expect(BulkCellValues.encode(FieldType.Number, ''), '');
  });
  test('URL accepts HTTP(S), clear, and rejects invalid schemes', () {
    expect(BulkCellValues.encode(FieldType.URL, 'https://example.com/a'), 'https://example.com/a');
    expect(BulkCellValues.encode(FieldType.URL, 'javascript:alert(1)'), isNull);
    expect(BulkCellValues.encode(FieldType.URL, ''), '');
  });
  test('computed backing fields cannot be edited', () {
    final field = FieldPB(id: 'a', fieldType: FieldType.RichText);
    expect(BulkCellValues.supportsField(field, {'a'}), isFalse);
    expect(BulkCellValues.supportsField(field, {}), isTrue);
    expect(BulkCellValues.supports(FieldType.CreatedTime), isFalse);
  });
  test('selection changes invalidate confirmation', () {
    expect(BulkCellValues.sameSelection({'a', 'b'}, {'b', 'a'}), isTrue);
    expect(BulkCellValues.sameSelection({'a', 'b'}, {'a', 'c'}), isFalse);
  });
}
