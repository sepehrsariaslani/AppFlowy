import 'package:appflowy_ui/src/theme/appflowy_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

typedef AFBaseButtonColorBuilder = Color Function(
  BuildContext context,
  bool isHovering,
  bool disabled,
);

typedef AFBaseButtonBorderColorBuilder = Color Function(
  BuildContext context,
  bool isHovering,
  bool disabled,
  bool isFocused,
);

class AFBaseButton extends StatefulWidget {
  const AFBaseButton({
    super.key,
    required this.onTap,
    required this.builder,
    required this.padding,
    required this.borderRadius,
    this.borderColor,
    this.backgroundColor,
    this.ringColor,
    this.disabled = false,
    this.autofocus = false,
    this.showFocusRing = true,
  });

  final VoidCallback? onTap;

  final AFBaseButtonBorderColorBuilder? borderColor;
  final AFBaseButtonBorderColorBuilder? ringColor;
  final AFBaseButtonColorBuilder? backgroundColor;

  final EdgeInsetsGeometry padding;
  final double borderRadius;
  final bool disabled;
  final bool autofocus;
  final bool showFocusRing;

  final Widget Function(
    BuildContext context,
    bool isHovering,
    bool disabled,
  ) builder;

  @override
  State<AFBaseButton> createState() => _AFBaseButtonState();
}

class _AFBaseButtonState extends State<AFBaseButton> {
  final FocusNode focusNode = FocusNode();

  bool isHovering = false;
  bool isFocused = false;

  bool get disabled => widget.disabled || widget.onTap == null;
  bool get hovering => !disabled && isHovering;
  bool get focused => !disabled && isFocused;

  @override
  void didUpdateWidget(covariant AFBaseButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (disabled && focusNode.hasFocus) {
      focusNode.unfocus();
    }
  }

  @override
  void dispose() {
    focusNode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final Color borderColor = _buildBorderColor(context);
    final Color backgroundColor = _buildBackgroundColor(context);
    final Color ringColor = _buildRingColor(context);

    return Semantics(
      button: true,
      enabled: !disabled,
      child: Shortcuts(
        shortcuts: const <ShortcutActivator, Intent>{
          SingleActivator(LogicalKeyboardKey.enter): ActivateIntent(),
          SingleActivator(LogicalKeyboardKey.space): ActivateIntent(),
        },
        child: Actions(
      actions: {
        ActivateIntent: CallbackAction<ActivateIntent>(
          onInvoke: (_) {
            if (!disabled) {
              widget.onTap?.call();
            }
            return;
          },
        ),
      },
      child: Focus(
        focusNode: focusNode,
        onFocusChange: (isFocused) {
          setState(() => this.isFocused = isFocused);
        },
        autofocus: widget.autofocus && !disabled,
        canRequestFocus: !disabled,
        skipTraversal: disabled,
        child: MouseRegion(
          cursor: disabled ? SystemMouseCursors.basic : SystemMouseCursors.click,
          onEnter: (_) => setState(() => isHovering = true),
          onExit: (_) => setState(() => isHovering = false),
          child: GestureDetector(
            onTap: disabled ? null : widget.onTap,
            behavior: HitTestBehavior.opaque,
            child: DecoratedBox(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(widget.borderRadius),
                border: focused && widget.showFocusRing
                    ? Border.all(
                        color: ringColor,
                        width: 2,
                        strokeAlign: BorderSide.strokeAlignOutside,
                      )
                    : null,
              ),
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: backgroundColor,
                  border: Border.all(color: borderColor),
                  borderRadius: BorderRadius.circular(widget.borderRadius),
                ),
                child: Padding(
                  padding: widget.padding,
                  child: widget.builder(
                    context,
                    hovering,
                    disabled,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
        ),
      ),
    );
  }

  Color _buildBorderColor(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    return widget.borderColor
            ?.call(context, hovering, disabled, focused) ??
        theme.borderColorScheme.primary;
  }

  Color _buildBackgroundColor(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    return widget.backgroundColor?.call(context, hovering, disabled) ??
        theme.fillColorScheme.content;
  }

  Color _buildRingColor(BuildContext context) {
    final theme = AppFlowyTheme.of(context);

    if (widget.ringColor != null) {
      return widget.ringColor!
          .call(context, hovering, disabled, focused);
    }

    if (focused) {
      return theme.borderColorScheme.themeThick.withAlpha(128);
    }

    return Colors.transparent;
  }
}
