import 'package:flutter/material.dart';

/// Common semantic selection-control colors; kept independent of the platform
/// geometry and the user's chosen palette.
class NotionControlThemes {
  const NotionControlThemes(this.colors, {required this.mobile});
  final ColorScheme colors;
  final bool mobile;

  Color _selection(Set<WidgetState> states) {
    if (states.contains(WidgetState.disabled)) {
      return colors.onSurface.withValues(alpha: .30);
    }
    return states.contains(WidgetState.selected) ? colors.primary : colors.onSurfaceVariant;
  }

  Color _interaction(Set<WidgetState> states) {
    if (states.contains(WidgetState.disabled)) return Colors.transparent;
    if (states.contains(WidgetState.pressed)) {
      return colors.primary.withValues(alpha: .16);
    }
    if (states.contains(WidgetState.focused)) {
      return colors.primary.withValues(alpha: .14);
    }
    if (states.contains(WidgetState.hovered)) {
      return colors.onSurface.withValues(alpha: .08);
    }
    return Colors.transparent;
  }

  CheckboxThemeData get checkbox => CheckboxThemeData(
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(3)),
    side: WidgetStateBorderSide.resolveWith((states) => BorderSide(
      color: states.contains(WidgetState.disabled)
          ? colors.onSurface.withValues(alpha: .30)
          : colors.onSurfaceVariant,
    ),),
    overlayColor: WidgetStateProperty.resolveWith(_interaction),
    fillColor: WidgetStateProperty.resolveWith((states) =>
      states.contains(WidgetState.selected) ? _selection(states) : Colors.transparent,),
    checkColor: WidgetStateProperty.resolveWith((states) =>
      states.contains(WidgetState.disabled) ? colors.surface : colors.onPrimary,),
    materialTapTargetSize: mobile ? MaterialTapTargetSize.padded : MaterialTapTargetSize.shrinkWrap,
  );

  RadioThemeData get radio => RadioThemeData(
    fillColor: WidgetStateProperty.resolveWith(_selection),
    overlayColor: WidgetStateProperty.resolveWith(_interaction),
    materialTapTargetSize: mobile ? MaterialTapTargetSize.padded : MaterialTapTargetSize.shrinkWrap,
  );

  SwitchThemeData get toggle => SwitchThemeData(
    overlayColor: WidgetStateProperty.resolveWith(_interaction),
    thumbColor: WidgetStateProperty.resolveWith((states) =>
      states.contains(WidgetState.disabled) ? colors.onSurface.withValues(alpha: .30)
          : states.contains(WidgetState.selected) ? colors.onPrimary : colors.surface,),
    trackColor: WidgetStateProperty.resolveWith((states) =>
      states.contains(WidgetState.disabled) ? colors.onSurface.withValues(alpha: .12)
          : states.contains(WidgetState.selected) ? colors.primary : colors.onSurfaceVariant,),
    materialTapTargetSize: mobile ? MaterialTapTargetSize.padded : MaterialTapTargetSize.shrinkWrap,
  );

  ChipThemeData get chip => ChipThemeData(
    backgroundColor: colors.surfaceContainerHighest,
    selectedColor: colors.secondaryContainer,
    disabledColor: colors.surfaceContainerHighest.withValues(alpha: .45),
    labelStyle: TextStyle(color: colors.onSurface, fontSize: 13),
    secondaryLabelStyle: TextStyle(color: colors.onSecondaryContainer, fontSize: 13),
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4)),
    side: BorderSide(color: colors.outlineVariant),
    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
  );

  SnackBarThemeData get snackBar => SnackBarThemeData(
    backgroundColor: colors.onSurface,
    contentTextStyle: TextStyle(color: colors.surface),
    actionTextColor: colors.surface,
    behavior: SnackBarBehavior.floating,
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
  );

  ProgressIndicatorThemeData get progress => ProgressIndicatorThemeData(
    color: colors.primary,
    linearTrackColor: colors.surfaceContainerHighest,
    circularTrackColor: colors.surfaceContainerHighest,
    linearMinHeight: 3,
  );
}
