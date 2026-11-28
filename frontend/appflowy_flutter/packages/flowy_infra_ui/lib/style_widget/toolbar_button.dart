import 'package:flowy_infra/size.dart';
import 'package:flowy_infra_ui/widget/flowy_tooltip.dart';
import 'package:flutter/material.dart';

class FlowyToolbarButton extends StatelessWidget {
  final Widget child;
  final VoidCallback? onPressed;
  final EdgeInsets padding;
  final String? tooltip;

  const FlowyToolbarButton({
    super.key,
    this.onPressed,
    this.tooltip,
    this.padding = const EdgeInsets.symmetric(vertical: 8, horizontal: 6),
    required this.child,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final mobile = theme.platform == TargetPlatform.android || theme.platform == TargetPlatform.iOS;
    final tooltipMessage = tooltip;

    return FlowyTooltip(
      message: tooltipMessage,
      padding: EdgeInsets.zero,
      child: RawMaterialButton(
        clipBehavior: Clip.antiAlias,
        constraints: BoxConstraints(minWidth: mobile ? 44 : 30, minHeight: mobile ? 44 : 30),
        hoverElevation: 0,
        highlightElevation: 0,
        padding: EdgeInsets.zero,
        shape: const RoundedRectangleBorder(borderRadius: Corners.s4Border),
        hoverColor: Theme.of(context).hoverColor,
        focusColor: Theme.of(context).colorScheme.primary.withValues(alpha: .12),
        splashColor: Colors.transparent,
        highlightColor: theme.colorScheme.onSurface.withValues(alpha: .08),
        elevation: 0,
        onPressed: onPressed,
        child: Padding(padding: padding, child: child),
      ),
    );
  }
}
