import 'dart:convert';

import 'package:appflowy/plugins/database/forms/form_report_values.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  FormReportValue decode(FieldType type, List<int> bytes) =>
      decodeFormReportValue(type, bytes, yes: 'بله', no: 'خیر');

  test('missing checkbox is unknown', () {
    expect(decode(FieldType.Checkbox, []).hasValue, isFalse);
    expect(decode(FieldType.Checkbox, CheckboxCellDataPB(isChecked: true).writeToBuffer()).text, 'بله');
  });
  test('URL uses protobuf', () {
    expect(decode(FieldType.URL, URLCellDataPB(content: 'https://example.com').writeToBuffer()).text, 'https://example.com');
  });
  test('counts use distinct option IDs', () {
    final a = decode(FieldType.MultiSelect, SelectOptionCellDataPB(selectOptions: [
      SelectOptionPB(id: 'a', name: 'same'),
      SelectOptionPB(id: 'a', name: 'same'),
      SelectOptionPB(id: 'b', name: 'same'),
    ],).writeToBuffer(),);
    final counts = countFormReportChoices([a, const FormReportValue('same', choices: {'a': 'same'})]);
    expect(counts.map((c) => c.id), ['a', 'b']);
    expect(counts.map((c) => c.count), [2, 1]);
  });
  test('CSV quoting, formula neutralization and UTF8 BOM', () {
    expect(escapeFormReportCsv('a,"b"'), '"a,""b"""');
    expect(escapeFormReportCsv(' =1+1'), '"\' =1+1"');
    expect(escapeFormReportCsv('\t@SUM(A1)'), '"\'\t@SUM(A1)"');
    final encoded = encodeFormReportCsv([['فارسی', 'a\nb']]);
    expect(encoded.take(3), [239, 187, 191]);
    expect(utf8.decode(encoded.skip(3).toList()), '"فارسی","a\nb"\r\n');
  });
}
