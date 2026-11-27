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
    final tooltipMessage = tooltip ?? '';

    return FlowyTooltip(
      message: tooltipMessage,
      padding: EdgeInsets.zero,
      child: RawMaterialButton(
        clipBehavior: Clip.antiAlias,
        constraints: const BoxConstraints(minWidth: 30, minHeight: 30),
        hoverElevation: 0,
        highlightElevation: 0,
        padding: EdgeInsets.zero,
        shape: const RoundedRectangleBorder(borderRadius: Corners.s4Border),
        hoverColor: Theme.of(context).hoverColor,
        focusColor: Theme.of(context).colorScheme.primary.withValues(alpha: .12),
        splashColor: Colors.transparent,
        highlightColor: Colors.transparent,
        elevation: 0,
        onPressed: onPressed,
        child: child,
      ),
    );
  }
}
