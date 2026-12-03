import 'dart:math' as math;

import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';

class MobileQuickActionButton extends StatelessWidget {
  const MobileQuickActionButton({
    super.key,
    required this.onTap,
    required this.icon,
    required this.text,
    this.textColor,
    this.iconColor,
    this.iconSize,
    this.enable = true,
    this.rightIconBuilder,
  });

  final VoidCallback onTap;
  final FlowySvgData icon;
  final String text;
  final Color? textColor;
  final Color? iconColor;
  final Size? iconSize;
  final bool enable;
  final WidgetBuilder? rightIconBuilder;

  @override
  Widget build(BuildContext context) {
    final iconSize = this.iconSize ?? const Size.square(18);
    final theme = AppFlowyTheme.maybeOf(context);
    final colors = Theme.of(context).colorScheme;
    return Opacity(
      opacity: enable ? 1.0 : 0.5,
      child: InkWell(
        onTap: enable ? onTap : null,
        overlayColor:
            enable ? null : const WidgetStatePropertyAll(Colors.transparent),
        splashColor: Colors.transparent,
        child: Container(
          constraints: const BoxConstraints(minHeight: 52),
          padding: EdgeInsets.symmetric(horizontal: theme?.spacing.l ?? 16, vertical: theme?.spacing.s ?? 8),
          child: Row(
            children: [
              FlowySvg(
                icon,
                size: iconSize,
                color: iconColor ?? theme?.iconColorScheme.primary ?? colors.onSurface,
              ),
              HSpace(math.max(0.0, 30 - iconSize.width)),
              Expanded(
                child: FlowyText.regular(
                  text,
                  fontSize: 16,
                  color: textColor ?? theme?.textColorScheme.primary ?? colors.onSurface,
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              if (rightIconBuilder != null) rightIconBuilder!(context),
            ],
          ),
        ),
      ),
    );
  }
}

class MobileQuickActionDivider extends StatelessWidget {
  const MobileQuickActionDivider({super.key});

  @override
  Widget build(BuildContext context) {
    return const Divider(height: 0.5, thickness: 0.5);
  }
}
