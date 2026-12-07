import 'package:flutter/material.dart';

/// Shared Notion-inspired Feed geometry and semantic controls.
abstract final class FeedUi {
  static const double radius = 6;
  static const double controlRadius = 4;
  static const double gutter = 16;
  static const double cardGap = 12;
  static const double cardPadding = 20;
  static const double mobilePadding = 16;
  static const double readingWidth = 680;
  static const double wideWidth = 1000;
  static const double iconSize = 16;
  static const double blockGap = 4;

  static bool touch(BuildContext context) => switch (Theme.of(context).platform) {
    TargetPlatform.iOS || TargetPlatform.android => true,
    _ => false,
  };
  static double controlHeight(BuildContext context) => touch(context) ? 44 : 30;

  static TextStyle? title(BuildContext context) =>
    Theme.of(context).textTheme.titleLarge?.copyWith(
      fontSize: 20, fontWeight: FontWeight.w600, height: 1.4,);
  static TextStyle? body(BuildContext context) =>
    Theme.of(context).textTheme.bodyMedium?.copyWith(fontSize: 14, height: 1.55);
  static TextStyle? meta(BuildContext context) =>
    Theme.of(context).textTheme.bodySmall?.copyWith(
      color: Theme.of(context).colorScheme.onSurfaceVariant,
      fontSize: 12, fontWeight: FontWeight.w400, height: 1.4,);

  static ButtonStyle actionStyle(BuildContext context, {
    bool primary = false, bool selected = false, bool iconOnly = false,
    bool outline = false,
  }) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final height = controlHeight(context);
    final foreground = primary ? colors.onPrimary :
      selected ? colors.primary : colors.onSurfaceVariant;
    return ButtonStyle(
      foregroundColor: WidgetStateProperty.resolveWith((states) =>
        states.contains(WidgetState.disabled) ? theme.disabledColor : foreground,),
      backgroundColor: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.disabled)) {
          return primary ? colors.primary.withValues(alpha: .25) : Colors.transparent;
        }
        if (primary) return colors.primary;
        return selected ? colors.primary.withValues(alpha: .09) : Colors.transparent;
      }),
      overlayColor: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.pressed) || states.contains(WidgetState.focused)) {
          return foreground.withValues(alpha: .14);
        }
        if (states.contains(WidgetState.hovered)) return foreground.withValues(alpha: .08);
        return Colors.transparent;
      }),
      minimumSize: WidgetStatePropertyAll(Size(iconOnly ? height : 0, height)),
      fixedSize: iconOnly ? WidgetStatePropertyAll(Size.square(height)) : null,
      padding: WidgetStatePropertyAll(iconOnly ? EdgeInsets.zero :
        const EdgeInsets.symmetric(horizontal: 8, vertical: 4),),
      textStyle: WidgetStatePropertyAll(theme.textTheme.bodyMedium?.copyWith(
        fontSize: 13, fontWeight: FontWeight.w500, height: 1.3,),),
      shape: const WidgetStatePropertyAll(RoundedRectangleBorder(
        borderRadius: BorderRadius.all(Radius.circular(controlRadius)),),),
      side: outline ? WidgetStatePropertyAll(BorderSide(color: theme.dividerColor)) : null,
      elevation: const WidgetStatePropertyAll(0),
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      visualDensity: VisualDensity.standard,
    );
  }

  static ThemeData theme(BuildContext context) {
    final theme = Theme.of(context);
    final border = OutlineInputBorder(
      borderRadius: BorderRadius.circular(controlRadius),
      borderSide: BorderSide(color: theme.dividerColor),
    );
    return theme.copyWith(
      textButtonTheme: TextButtonThemeData(style: actionStyle(context)),
      outlinedButtonTheme: OutlinedButtonThemeData(style: actionStyle(context, outline: true)),
      filledButtonTheme: FilledButtonThemeData(style: actionStyle(context, primary: true)),
      iconButtonTheme: IconButtonThemeData(style: actionStyle(context, iconOnly: true)),
      inputDecorationTheme: theme.inputDecorationTheme.copyWith(
        isDense: true,
        contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
        border: border, enabledBorder: border,
        focusedBorder: border.copyWith(borderSide: BorderSide(
          color: theme.colorScheme.primary, width: 1.5,),),),
      popupMenuTheme: theme.popupMenuTheme.copyWith(
        color: theme.colorScheme.surface, elevation: 3,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(radius),
          side: BorderSide(color: theme.dividerColor),),),
    );
  }
}

class FeedIconButton extends StatelessWidget {
  const FeedIconButton({super.key, required this.tooltip, required this.icon,
    required this.onPressed, this.selected = false,});
  final String tooltip;
  final IconData icon;
  final VoidCallback? onPressed;
  final bool selected;

  @override
  Widget build(BuildContext context) => Tooltip(
    message: tooltip,
    child: Semantics(label: tooltip, selected: selected, child: TextButton(
      onPressed: onPressed,
      style: FeedUi.actionStyle(context, iconOnly: true, selected: selected),
      child: Icon(icon, size: FeedUi.iconSize),
    ),),
  );
}

class FeedAction extends StatelessWidget {
  const FeedAction({super.key, required this.label, required this.onPressed,
    this.icon, this.primary = false, this.selected = false,});
  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final bool primary, selected;

  @override
  Widget build(BuildContext context) => TextButton(
    onPressed: onPressed,
    style: FeedUi.actionStyle(context, primary: primary, selected: selected),
    child: Row(mainAxisSize: MainAxisSize.min, children: [
      if (icon != null) ...[
        Icon(icon, size: FeedUi.iconSize),
        const SizedBox(width: 6),
      ],
      Text(label),
    ],),
  );
}
