import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

class SharedSectionEmpty extends StatelessWidget {
  const SharedSectionEmpty({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    return Center(
      child: SingleChildScrollView(
        padding: EdgeInsets.all(theme.spacing.xl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            FlowySvg(
              FlowySvgs.empty_shared_section_m,
              color: theme.iconColorScheme.tertiary,
            ),
            SizedBox(height: theme.spacing.l),
            Text(
              'notionUi.sharedSectionEmptyTitle'.tr(),
              style: theme.textStyle.heading3.enhanced(
                color: theme.textColorScheme.secondary,
              ),
              textAlign: TextAlign.center,
            ),
            SizedBox(height: theme.spacing.xs),
            Text(
              'notionUi.sharedSectionEmptyDescription'.tr(),
              style: theme.textStyle.heading4.standard(
                color: theme.textColorScheme.secondary,
              ),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }
}
