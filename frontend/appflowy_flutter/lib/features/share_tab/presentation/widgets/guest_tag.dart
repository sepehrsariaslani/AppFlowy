import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

class GuestTag extends StatelessWidget {
  const GuestTag({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    final foreground = readableTagForeground(
      theme.fillColorScheme.warningLight,
      theme.surfaceColorScheme.primary,
      theme.textColorScheme.warning,
    );
    return Container(
      padding: EdgeInsets.symmetric(
        horizontal: theme.spacing.s,
        vertical: theme.spacing.xs / 2,
      ),
      decoration: BoxDecoration(
        color: theme.fillColorScheme.warningLight,
        borderRadius: BorderRadius.circular(theme.borderRadius.xs),
      ),
      child: Text(
        LocaleKeys.shareTab_guest.tr(),
        softWrap: true,
        textAlign: TextAlign.start,
        style: theme.textStyle.caption
            .standard(
              color: foreground,
            )
            .copyWith(
              height: 16.0 / 12.0,
            ),
      ),
    );
  }
}
