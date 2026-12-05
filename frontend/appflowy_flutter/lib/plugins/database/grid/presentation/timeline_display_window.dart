import 'package:flutter/material.dart';

enum TimelineDisplayLimit {
  all(null),
  ten(10),
  twentyFive(25),
  fifty(50),
  oneHundred(100);

  const TimelineDisplayLimit(this.rows);

  final int? rows;
}

/// Only receives row IDs already visible under the view's filters and folds.
class TimelineDisplayWindow {
  TimelineDisplayWindow(Iterable<String> orderedIds, TimelineDisplayLimit limit)
      : _rows = orderedIds.where((id) => id.isNotEmpty).toSet(),
        _maximum = limit.rows;

  final Set<String> _rows;
  final int? _maximum;
  int get total => _rows.length;
  bool get truncated => _maximum != null && total > _maximum!;
  late final Set<String> allowed = Set.unmodifiable(
    truncated ? _rows.take(_maximum!) : _rows,
  );
  int get shown => allowed.length;
}

class TimelineDisplayLimitMenu extends StatelessWidget {
  const TimelineDisplayLimitMenu({
    super.key,
    required this.label,
    required this.labels,
    required this.value,
    required this.onChanged,
  });

  final String label;
  final Map<TimelineDisplayLimit, String> labels;
  final TimelineDisplayLimit value;
  final ValueChanged<TimelineDisplayLimit>? onChanged;

  @override
  Widget build(BuildContext context) => PopupMenuButton<TimelineDisplayLimit>(
        tooltip: label,
        enabled: onChanged != null,
        initialValue: value,
        onSelected: onChanged,
        itemBuilder: (_) => [
          for (final choice in TimelineDisplayLimit.values)
            PopupMenuItem(value: choice, child: Text(labels[choice]!)),
        ],
        child: Semantics(
          label: label,
          value: labels[value],
          child: ExcludeSemantics(
            child: Padding(
              padding: const EdgeInsets.all(8),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(labels[value]!),
                  const SizedBox(width: 4),
                  const Icon(Icons.expand_more, size: 16),
                ],
              ),
            ),
          ),
        ),
      );
}
