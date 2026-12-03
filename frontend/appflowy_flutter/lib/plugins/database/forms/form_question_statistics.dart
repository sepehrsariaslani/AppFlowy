import 'package:appflowy/plugins/database/forms/form_report_values.dart';
import 'package:appflowy/plugins/database/forms/form_response_receipts.dart';

enum FormQuestionEligibility { active, inactive, unknown }

FormQuestionEligibility formQuestionEligibility(FormResponseReceipt receipt, String questionId) {
  final ids = receipt.activeQuestionIds;
  if (ids == null) return FormQuestionEligibility.unknown;
  return ids.contains(questionId)
      ? FormQuestionEligibility.active
      : FormQuestionEligibility.inactive;
}

Map<FormQuestionEligibility, int> countQuestionEligibility(
  Iterable<FormResponseReceipt> receipts, String questionId,
) {
  final counts = {for (final status in FormQuestionEligibility.values) status: 0};
  for (final receipt in receipts) {
    final status = formQuestionEligibility(receipt, questionId);
    counts[status] = counts[status]! + 1;
  }
  return Map.unmodifiable(counts);
}

class FormNumberStatistics {
  const FormNumberStatistics({
    required this.count, required this.excluded,
    this.minimum, this.maximum, this.mean, this.median,
  });
  final int count;
  final int excluded;
  final num? minimum;
  final num? maximum;
  final double? mean;
  final num? median;
}

/// Numeric reports use only finite numeric values decoded from actual
/// number cells. Formatted or malformed populated cells are not guessed.
FormNumberStatistics summarizeFormNumbers(Iterable<FormReportValue> values) {
  final numbers = <num>[];
  var excluded = 0;
  for (final value in values) {
    if (!value.hasValue) continue;
    final number = value.number;
    if (number == null || !number.isFinite) {
      excluded++;
    } else {
      numbers.add(number);
    }
  }
  if (numbers.isEmpty) return FormNumberStatistics(count: 0, excluded: excluded);
  numbers.sort();
  final n = numbers.length;
  // Divide before summing to avoid overflow on large, same-sign values.
  final mean = numbers.fold<double>(0, (total, number) => total + number / n);
  final middle = n ~/ 2;
  final median = n.isOdd ? numbers[middle] : numbers[middle - 1] / 2 + numbers[middle] / 2;
  return FormNumberStatistics(
    count: n, excluded: excluded,
    minimum: numbers.first, maximum: numbers.last,
    mean: mean.isFinite ? mean : null,
    median: median.isFinite ? median : null,
  );
}
