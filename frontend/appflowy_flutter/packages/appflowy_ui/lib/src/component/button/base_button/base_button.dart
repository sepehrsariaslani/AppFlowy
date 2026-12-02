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
    this.focusNode,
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

  /// Optional caller-owned focus node, e.g. for returning focus from a menu.
  final FocusNode? focusNode;

  final Widget Function(
    BuildContext context,
    bool isHovering,
    bool disabled,
  ) builder;

  @override
  State<AFBaseButton> createState() => _AFBaseButtonState();
}

class _AFBaseButtonState extends State<AFBaseButton> {
  final FocusNode _ownedFocusNode = FocusNode();
  FocusNode get focusNode => widget.focusNode ?? _ownedFocusNode;

  bool isHovering = false;
  bool _pressed = false;
  LogicalKeyboardKey? _pressedKey;

  void _setPressed(bool value) {
    if (mounted && _pressed != value) setState(() => _pressed = value);
  }

  bool get disabled => widget.disabled || widget.onTap == null;
  bool get hovering => !disabled && isHovering;
  bool get focused => !disabled && focusNode.hasFocus;

  @override
  void initState() {
    super.initState();
    FocusManager.instance.addListener(_primaryFocusChanged);
  }

  void _primaryFocusChanged() {
    if (!mounted || _pressedKey == null || focusNode.hasPrimaryFocus) return;
    setState(() => _pressedKey = null);
  }

  @override
  void didUpdateWidget(covariant AFBaseButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.focusNode != widget.focusNode) {
      _pressedKey = null;
    }
    if (disabled) {
      _pressed = false;
      _pressedKey = null;
      isHovering = false;
    }
    if (disabled && focusNode.hasPrimaryFocus) {
      focusNode.unfocus();
    }
  }

  @override
  void dispose() {
    FocusManager.instance.removeListener(_primaryFocusChanged);
    _ownedFocusNode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final Color borderColor = _buildBorderColor(context);
    final baseColor = _buildBackgroundColor(context);
    final keyboardPressed = _pressedKey != null && focusNode.hasPrimaryFocus;
    final Color backgroundColor = (_pressed || keyboardPressed) && !disabled
        ? Color.alphaBlend(
            Theme.of(context).colorScheme.onSurface.withValues(alpha: .10),
            baseColor,
          )
        : baseColor;
    final Color ringColor = _buildRingColor(context);

    final platform = Theme.of(context).platform;
    final mobile = platform == TargetPlatform.android ||
        platform == TargetPlatform.iOS;
    return Semantics(
      button: true,
      enabled: !disabled,
      onTap: disabled ? null : widget.onTap,
      child: Focus(
        focusNode: focusNode,
        onFocusChange: (_) {
          if (mounted) {
            setState(() {
              if (!focusNode.hasPrimaryFocus) _pressedKey = null;
            });
          }
        },
        autofocus: widget.autofocus && !disabled,
        canRequestFocus: !disabled,
        skipTraversal: disabled,
        onKeyEvent: (_, event) {
          // A nested text field/menu must receive its own keyboard input.
          if (disabled || !focusNode.hasPrimaryFocus) {
            return KeyEventResult.ignored;
          }
          if (event.logicalKey == LogicalKeyboardKey.enter ||
              event.logicalKey == LogicalKeyboardKey.space) {
            if (event is KeyDownEvent) {
              setState(() => _pressedKey = event.logicalKey);
              widget.onTap?.call();
            } else if (event is KeyUpEvent && _pressedKey == event.logicalKey) {
              setState(() => _pressedKey = null);
            }
            return KeyEventResult.handled;
          }
          return KeyEventResult.ignored;
        },
        child: MouseRegion(
          cursor: disabled ? SystemMouseCursors.basic : SystemMouseCursors.click,
          onEnter: (_) {
            if (!disabled) setState(() => isHovering = true);
          },
          onExit: (_) => setState(() => isHovering = false),
          child: GestureDetector(
            onTapDown: disabled ? null : (_) => _setPressed(true),
            onTapUp: disabled ? null : (_) => _setPressed(false),
            onTapCancel: disabled ? null : () => _setPressed(false),
            excludeFromSemantics: true,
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
                child: ConstrainedBox(
                  constraints: BoxConstraints(
                    minHeight: mobile ? 44 : 0,
                    minWidth: mobile ? 44 : 0,
                  ),
                  child: Padding(
                    padding: widget.padding,
                    child: widget.builder(context, hovering, disabled),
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
    if (widget.ringColor != null) {
      return widget.ringColor!
          .call(context, hovering, disabled, focused);
    }

    if (focused) {
      return Theme.of(context).colorScheme.primary;
    }

    return Colors.transparent;
  }
}
