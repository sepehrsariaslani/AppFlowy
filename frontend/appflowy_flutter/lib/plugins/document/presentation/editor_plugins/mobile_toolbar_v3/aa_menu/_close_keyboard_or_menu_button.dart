import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:easy_localization/easy_localization.dart';

class CloseKeyboardOrMenuButton extends StatelessWidget {
  const CloseKeyboardOrMenuButton({
    super.key,
    required this.onPressed,
  });

  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final label = 'notionUi.shortcutDismiss'.tr();
    return Tooltip(
      message: label,
      child: Semantics(
        label: label,
        button: true,
        child: SizedBox(
          width: 62,
          height: 44,
          child: FlowyButton(
            text: const FlowySvg(FlowySvgs.m_toolbar_keyboard_m),
            onTap: onPressed,
          ),
        ),
      ),
    );
  }
}
