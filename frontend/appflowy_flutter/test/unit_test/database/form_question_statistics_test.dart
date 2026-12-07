import 'package:appflowy/plugins/database/forms/form_question_statistics.dart';
import 'package:appflowy/plugins/database/forms/form_report_values.dart';
import 'package:appflowy/plugins/database/forms/form_response_receipts.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('legacy receipt is unknown rather than inactive', () {
    final date = DateTime.utc(2026, 12, 3);
    final counts = countQuestionEligibility([
      FormResponseReceipt(rowId: 'old', submittedAt: date),
      FormResponseReceipt(rowId: 'a', submittedAt: date, activeQuestionIds: ['q']),
      FormResponseReceipt(rowId: 'b', submittedAt: date, activeQuestionIds: ['other']),
    ], 'q',);
    expect(counts[FormQuestionEligibility.active], 1);
    expect(counts[FormQuestionEligibility.inactive], 1);
    expect(counts[FormQuestionEligibility.unknown], 1);
  });

  test('numeric summary excludes nonnumeric populated cells and empty cells', () {
    final stats = summarizeFormNumbers([
      const FormReportValue('-3', number: -3),
      const FormReportValue('0', number: 0),
      const FormReportValue('3.5', number: 3.5),
      const FormReportValue('7', number: 7),
      const FormReportValue('unknown'),
      const FormReportValue(''),
    ]);
    expect(stats.count, 4);
    expect(stats.excluded, 1);
    expect(stats.minimum, -3);
    expect(stats.maximum, 7);
    expect(stats.mean, 1.875);
    expect(stats.median, 1.75);
  });

  test('empty numeric summary never invents zero values', () {
    final stats = summarizeFormNumbers([const FormReportValue('')]);
    expect(stats.count, 0);
    expect(stats.mean, isNull);
    expect(stats.median, isNull);
  });
}
