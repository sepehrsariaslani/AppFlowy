import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';

/// The label inside the existing unscheduled-events button.
class CalendarUnscheduledCount extends StatelessWidget {
  const CalendarUnscheduledCount({super.key, required this.count});

  final int count;

  @override
  Widget build(BuildContext context) {
    final displayCount = context.locale.languageCode == 'fa'
        ? NumberFormat('0', 'fa').format(count)
        : count.toString();
    final title = 'calendar.settings.noDateTitle'.tr(context: context);

    return FlowyTooltip(
      message: 'calendar.settings.noDateHint'.plural(
        count,
        context: context,
        namedArgs: {'count': displayCount},
      ),
      child: FlowyText.regular('$title ($displayCount)', fontSize: 10),
    );
  }
}
