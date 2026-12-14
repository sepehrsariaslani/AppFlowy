import 'package:flowy_infra/theme_extension.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

class ToggleStyle {
  const ToggleStyle({
    required this.height,
    required this.width,
    required this.thumbRadius,
  });

  const ToggleStyle.big()
      : height = 16,
        width = 27,
        thumbRadius = 14;

  const ToggleStyle.small()
      : height = 10,
        width = 16,
        thumbRadius = 8;

  const ToggleStyle.mobile()
      : height = 24,
        width = 42,
        thumbRadius = 18;

  final double height;
  final double width;
  final double thumbRadius;
}

class Toggle extends StatefulWidget {
  const Toggle({
    super.key,
    required this.value,
    required this.onChanged,
    this.style = const ToggleStyle.big(),
    this.thumbColor,
    this.activeBackgroundColor,
    this.inactiveBackgroundColor,
    this.duration = const Duration(milliseconds: 150),
    this.padding = const EdgeInsets.all(8.0),
  });

  final bool value;
  final void Function(bool) onChanged;
  final ToggleStyle style;
  final Color? thumbColor;
  final Color? activeBackgroundColor;
  final Color? inactiveBackgroundColor;
  final EdgeInsets padding;
  final Duration duration;

  @override
  State<Toggle> createState() => _ToggleState();
}

class _ToggleState extends State<Toggle> {
  bool _focusHighlight = false;

  void _activate() => widget.onChanged(!widget.value);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final value = widget.value;
    final style = widget.style;
    final backgroundColor = value
        ? widget.activeBackgroundColor ?? colors.primary
        : widget.inactiveBackgroundColor ??
            AFThemeExtension.of(context).toggleButtonBGColor;
    final thumbColor = widget.thumbColor ??
        (ThemeData.estimateBrightnessForColor(backgroundColor) == Brightness.dark
            ? Colors.white : Colors.black87);
    final mobile = theme.platform == TargetPlatform.android ||
        theme.platform == TargetPlatform.iOS;
    final reduceMotion = MediaQuery.maybeOf(context)?.disableAnimations ?? false;
    return Semantics(
      toggled: value,
      child: FocusableActionDetector(
        mouseCursor: SystemMouseCursors.click,
        onShowFocusHighlight: (visible) => setState(() => _focusHighlight = visible),
        shortcuts: const <ShortcutActivator, Intent>{
          SingleActivator(LogicalKeyboardKey.space): ActivateIntent(),
          SingleActivator(LogicalKeyboardKey.enter): ActivateIntent(),
        },
        actions: <Type, Action<Intent>>{
          ActivateIntent: CallbackAction<ActivateIntent>(onInvoke: (_) {
            _activate();
            return null;
          },),
        },
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: _activate,
          child: ConstrainedBox(
            constraints: BoxConstraints(
              minHeight: mobile ? 44 : 0,
              minWidth: mobile ? 44 : 0,
            ),
            child: Padding(
              padding: widget.padding,
              child: Center(
                widthFactor: 1,
                heightFactor: 1,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(style.height / 2),
                    border: _focusHighlight
                        ? Border.all(color: colors.primary, width: 2,
                            strokeAlign: BorderSide.strokeAlignOutside,)
                        : null,
                  ),
                  child: SizedBox(
                    height: style.height,
                    width: style.width,
                    child: Stack(
                      children: [
                        Positioned.fill(
                          child: DecoratedBox(
                            decoration: BoxDecoration(
                              color: backgroundColor,
                              borderRadius: BorderRadius.circular(style.height / 2),
                            ),
                          ),
                        ),
                        AnimatedPositionedDirectional(
                          duration: reduceMotion ? Duration.zero : widget.duration,
                          top: (style.height - style.thumbRadius) / 2,
                          start: value ? style.width - style.thumbRadius - 1 : 1,
                          child: Container(
                            height: style.thumbRadius,
                            width: style.thumbRadius,
                            decoration: BoxDecoration(
                              color: thumbColor,
                              borderRadius: BorderRadius.circular(style.thumbRadius / 2),
                            ),
                          ),
                        ),
                      ],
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
}
