import 'dart:convert';
import 'dart:typed_data';

import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';

const formReportMaxCells = 4000;
const formReportMaxCsvBytes = 8 * 1024 * 1024;
const formReportFieldTypes = {
  FieldType.RichText, FieldType.Number, FieldType.URL, FieldType.Checkbox,
  FieldType.SingleSelect, FieldType.MultiSelect, FieldType.DateTime,
  FieldType.Relation, FieldType.Media,
};

class FormReportValue {
  const FormReportValue(this.text, {this.choices = const {}, this.number});
  final String text;
  final Map<String, String> choices;
  final num? number;
  bool get hasValue => text.trim().isNotEmpty;
}

/// Decode native cell types. Missing data is unknown, not a negative answer.
FormReportValue decodeFormReportValue(
  FieldType type, List<int> data, {required String yes, required String no,}
) {
  if (data.isEmpty) return const FormReportValue('');
  switch (type) {
    case FieldType.RichText:
      return FormReportValue(utf8.decode(data));
    case FieldType.URL:
      return FormReportValue(URLCellDataPB.fromBuffer(data).content);
    case FieldType.Number:
      final text = utf8.decode(data);
      final parsed = num.tryParse(text.trim());
      return FormReportValue(text, number: parsed != null && parsed.isFinite ? parsed : null);
    case FieldType.Checkbox:
      final checked = CheckboxCellDataPB.fromBuffer(data).isChecked;
      final label = checked ? yes : no;
      return FormReportValue(label, choices: {checked ? 'yes' : 'no': label});
    case FieldType.SingleSelect:
    case FieldType.MultiSelect:
      final choices = <String, String>{};
      for (final option in SelectOptionCellDataPB.fromBuffer(data).selectOptions) {
        if (option.id.isEmpty) throw const FormatException('Missing option ID');
        choices[option.id] = option.name;
      }
      if (type == FieldType.SingleSelect && choices.length > 1) {
        throw const FormatException('Invalid single select');
      }
      return FormReportValue(choices.values.join(' | '), choices: choices);
    case FieldType.DateTime:
      final date = DateCellDataPB.fromBuffer(data);
      if (!date.hasTimestamp()) return const FormReportValue('');
      String iso(int seconds) => DateTime.fromMillisecondsSinceEpoch(
        seconds * 1000, isUtc: true,
      ).toIso8601String();
      final start = iso(date.timestamp.toInt());
      return FormReportValue(date.isRange && date.hasEndTimestamp()
          ? '$start / ${iso(date.endTimestamp.toInt())}' : start,);
    case FieldType.Relation:
      final count = RelationCellDataPB.fromBuffer(data).rowIds.toSet().length;
      return FormReportValue(count == 0 ? '' : '$count');
    case FieldType.Media:
      final count = MediaCellDataPB.fromBuffer(data).files.length;
      return FormReportValue(count == 0 ? '' : '$count');
    default:
      throw const FormatException('Unsupported report field');
  }
}

class FormReportChoiceCount {
  const FormReportChoiceCount(this.id, this.label, this.count);
  final String id;
  final String label;
  final int count;
}

List<FormReportChoiceCount> countFormReportChoices(Iterable<FormReportValue> values) {
  final counts = <String, FormReportChoiceCount>{};
  for (final value in values) {
    for (final choice in value.choices.entries) {
      counts[choice.key] = FormReportChoiceCount(
        choice.key, choice.value, (counts[choice.key]?.count ?? 0) + 1,
      );
    }
  }
  return counts.values.toList()..sort((a, b) {
    final order = b.count.compareTo(a.count);
    return order == 0 ? a.id.compareTo(b.id) : order;
  });
}

/// Quoting alone does not prevent spreadsheet formula injection.
String escapeFormReportCsv(String value) {
  final dangerous = RegExp(r'^[\s\u0000-\u0020\u007f\ufeff]*[=+@-]');
  final controlStart = RegExp(r'^[\t\r\n]');
  final safe = dangerous.hasMatch(value) || controlStart.hasMatch(value) ? "'$value" : value;
  return '"${safe.replaceAll('"', '""')}"';
}

List<int> encodeFormReportCsv(Iterable<List<String>> records) {
  final bytes = BytesBuilder();
  bytes.add(const [0xef, 0xbb, 0xbf]);
  for (final record in records) {
    final line = utf8.encode('${record.map(escapeFormReportCsv).join(',')}\r\n');
    if (bytes.length + line.length > formReportMaxCsvBytes) {
      throw StateError('Form CSV is too large');
    }
    bytes.add(line);
  }
  return bytes.takeBytes();
}
