import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

class GuestTag extends StatelessWidget {
  const GuestTag({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    return Container(
      padding: const EdgeInsetsDirectional.fromSTEB(6, 2, 6, 2),
      decoration: BoxDecoration(
        color: theme.fillColorScheme.warningLight,
        borderRadius: BorderRadius.circular(4),
      ),
      child: Text(
        LocaleKeys.shareTab_guest.tr(),
        softWrap: true,
        textAlign: TextAlign.start,
        style: theme.textStyle.caption
            .standard(
              color: theme.textColorScheme.warning,
            )
            .copyWith(
              height: 16.0 / 12.0,
            ),
      ),
    );
  }
}
