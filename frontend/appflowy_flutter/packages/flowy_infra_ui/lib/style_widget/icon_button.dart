import 'dart:io';

import 'package:flutter/material.dart';

import 'package:flowy_infra/size.dart';
import 'package:flowy_infra_ui/style_widget/hover.dart';
import 'package:flowy_infra_ui/widget/flowy_tooltip.dart';
import 'package:flowy_svg/flowy_svg.dart';

class FlowyIconButton extends StatelessWidget {
  final double width;
  final double? height;
  final Widget icon;
  final VoidCallback? onPressed;
  final Color? fillColor;
  final Color? hoverColor;
  final Color? iconColorOnHover;
  final EdgeInsets iconPadding;
  final BorderRadius? radius;
  final String? tooltipText;
  final InlineSpan? richTooltipText;
  final bool preferBelow;
  final BoxDecoration? decoration;
  final bool? isSelected;
  /// Opt in for standalone mobile actions, not inline icons in fixed cells.
  final bool ensureMinimumTouchTarget;

  const FlowyIconButton({
    super.key,
    this.width = 30,
    this.height,
    this.onPressed,
    this.fillColor = Colors.transparent,
    this.hoverColor,
    this.iconColorOnHover,
    this.iconPadding = EdgeInsets.zero,
    this.radius,
    this.decoration,
    this.tooltipText,
    this.richTooltipText,
    this.preferBelow = true,
    this.isSelected,
    this.ensureMinimumTouchTarget = false,
    required this.icon,
  }) : assert((richTooltipText != null && tooltipText == null) ||
            (richTooltipText == null && tooltipText != null) ||
            (richTooltipText == null && tooltipText == null));

  @override
  Widget build(BuildContext context) {
    Widget child = icon;
    final theme = Theme.of(context);
    final mobile = theme.platform == TargetPlatform.android || theme.platform == TargetPlatform.iOS;
    final size = Size(width, height ?? width);
    final targetSize = ensureMinimumTouchTarget && mobile
        ? Size(size.width < 44 ? 44 : size.width, size.height < 44 ? 44 : size.height)
        : size;
    final tooltipMessage = tooltipText;

    assert(size.width > iconPadding.horizontal);
    assert(size.height > iconPadding.vertical);

    child = SizedBox.fromSize(
      size: size,
      child: Padding(padding: iconPadding, child: Center(child: child)),
    );

    if (Platform.isMacOS || Platform.isWindows || Platform.isLinux) {
      child = FlowyHover(
        isSelected: isSelected != null ? () => isSelected! : null,
        style: HoverStyle(
            hoverColor: onPressed == null ? Colors.transparent : hoverColor ?? Theme.of(context).hoverColor,
            foregroundColorOnHover:
                iconColorOnHover ?? Theme.of(context).iconTheme.color,
            borderRadius: radius ?? Corners.s4Border
            //Do not set background here. Use [fillColor] instead.
            ),
        resetHoverOnRebuild: false,
        child: child,
      );
    }

    return Container(
      constraints: BoxConstraints.tightFor(
        width: targetSize.width,
        height: targetSize.height,
      ),
      decoration: decoration,
      child: FlowyTooltip(
        preferBelow: preferBelow,
        message: tooltipMessage,
        richMessage: richTooltipText,
        child: RawMaterialButton(
          padding: EdgeInsets.zero,
          constraints: BoxConstraints.tight(targetSize),
          materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
          clipBehavior: Clip.antiAlias,
          hoverElevation: 0,
          highlightElevation: 0,
          shape:
              RoundedRectangleBorder(borderRadius: radius ?? Corners.s4Border),
          fillColor: fillColor,
          hoverColor: Colors.transparent,
          focusColor: Theme.of(context).colorScheme.primary.withValues(alpha: .12),
          splashColor: Colors.transparent,
          highlightColor: Theme.of(context).colorScheme.onSurface.withValues(alpha: .08),
          elevation: 0,
          onPressed: onPressed,
          child: child,
        ),
      ),
    );
  }
}

class FlowyDropdownButton extends StatelessWidget {
  const FlowyDropdownButton({super.key, this.onPressed});

  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return FlowyIconButton(
      width: 16,
      onPressed: onPressed,
      icon: const FlowySvg(FlowySvgData("home/drop_down_show")),
    );
  }
}
