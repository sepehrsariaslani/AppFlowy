// workaround for toolbar theme color.

import 'package:flutter/material.dart';

class ToolbarColorExtension extends ThemeExtension<ToolbarColorExtension> {
  factory ToolbarColorExtension.light() => const ToolbarColorExtension(
        toolbarBackgroundColor: Color(0xFFFFFFFF),
        toolbarItemIconColor: Color(0xFF37352F),
        toolbarItemIconDisabledColor: Color(0xFF9D9A95),
        toolbarItemIconSelectedColor: Color(0xFF1764AE),
        toolbarItemSelectedBackgroundColor: Color(0xFFE7F3F8),
        toolbarMenuBackgroundColor: Color(0xFFFFFFFF),
        toolbarMenuItemBackgroundColor: Color(0xFFF7F7F5),
        toolbarMenuItemSelectedBackgroundColor: Color(0xFF1B6DC2),
        toolbarMenuIconColor: Color(0xFF37352F),
        toolbarMenuIconDisabledColor: Color(0xFF9D9A95),
        toolbarMenuIconSelectedColor: Color(0xFFFFFFFF),
        toolbarShadowColor: Color(0x2D000000),
      );

  factory ToolbarColorExtension.dark() => const ToolbarColorExtension(
        toolbarBackgroundColor: Color(0xFF202020),
        toolbarItemIconColor: Color(0xFFE6E5E2),
        toolbarItemIconDisabledColor: Color(0xFF777570),
        toolbarItemIconSelectedColor: Color(0xFF65AAF0),
        toolbarItemSelectedBackgroundColor: Color(0xFF303030),
        toolbarMenuBackgroundColor: Color(0xFF252525),
        toolbarMenuItemBackgroundColor: Color(0xFF303030),
        toolbarMenuItemSelectedBackgroundColor: Color(0xFF65AAF0),
        toolbarMenuIconColor: Color(0xFFE6E5E2),
        toolbarMenuIconDisabledColor: Color(0xFF777570),
        toolbarMenuIconSelectedColor: Color(0xFF191919),
        toolbarShadowColor: Color.fromARGB(80, 112, 112, 112),
      );

  factory ToolbarColorExtension.fromBrightness(Brightness brightness) =>
      brightness == Brightness.light
          ? ToolbarColorExtension.light()
          : ToolbarColorExtension.dark();

  factory ToolbarColorExtension.fromColorScheme(ColorScheme c) => ToolbarColorExtension(
        toolbarBackgroundColor: c.surface,
        toolbarItemIconColor: c.onSurface,
        toolbarItemIconDisabledColor: c.onSurface.withValues(alpha: .38),
        toolbarItemIconSelectedColor: c.primary,
        toolbarItemSelectedBackgroundColor: c.primary.withValues(alpha: .12),
        toolbarMenuBackgroundColor: c.surface,
        toolbarMenuItemBackgroundColor: c.surfaceContainerHighest,
        toolbarMenuItemSelectedBackgroundColor: c.primary,
        toolbarMenuIconColor: c.onSurface,
        toolbarMenuIconDisabledColor: c.onSurface.withValues(alpha: .38),
        toolbarMenuIconSelectedColor: c.onPrimary,
        toolbarShadowColor: c.shadow.withValues(alpha: .16),
      );

  const ToolbarColorExtension({
    required this.toolbarBackgroundColor,
    required this.toolbarItemIconColor,
    required this.toolbarItemIconDisabledColor,
    required this.toolbarItemIconSelectedColor,
    required this.toolbarMenuBackgroundColor,
    required this.toolbarMenuItemBackgroundColor,
    required this.toolbarMenuItemSelectedBackgroundColor,
    required this.toolbarItemSelectedBackgroundColor,
    required this.toolbarMenuIconColor,
    required this.toolbarMenuIconDisabledColor,
    required this.toolbarMenuIconSelectedColor,
    required this.toolbarShadowColor,
  });

  final Color toolbarBackgroundColor;

  final Color toolbarItemIconColor;
  final Color toolbarItemIconDisabledColor;
  final Color toolbarItemIconSelectedColor;
  final Color toolbarItemSelectedBackgroundColor;

  final Color toolbarMenuBackgroundColor;
  final Color toolbarMenuItemBackgroundColor;
  final Color toolbarMenuItemSelectedBackgroundColor;
  final Color toolbarMenuIconColor;
  final Color toolbarMenuIconDisabledColor;
  final Color toolbarMenuIconSelectedColor;

  final Color toolbarShadowColor;

  static ToolbarColorExtension of(BuildContext context) {
    return Theme.of(context).extension<ToolbarColorExtension>()!;
  }

  @override
  ToolbarColorExtension copyWith({
    Color? toolbarBackgroundColor,
    Color? toolbarItemIconColor,
    Color? toolbarItemIconDisabledColor,
    Color? toolbarItemIconSelectedColor,
    Color? toolbarMenuBackgroundColor,
    Color? toolbarItemSelectedBackgroundColor,
    Color? toolbarMenuItemBackgroundColor,
    Color? toolbarMenuItemSelectedBackgroundColor,
    Color? toolbarMenuIconColor,
    Color? toolbarMenuIconDisabledColor,
    Color? toolbarMenuIconSelectedColor,
    Color? toolbarShadowColor,
  }) {
    return ToolbarColorExtension(
      toolbarBackgroundColor:
          toolbarBackgroundColor ?? this.toolbarBackgroundColor,
      toolbarItemIconColor: toolbarItemIconColor ?? this.toolbarItemIconColor,
      toolbarItemIconDisabledColor:
          toolbarItemIconDisabledColor ?? this.toolbarItemIconDisabledColor,
      toolbarItemIconSelectedColor:
          toolbarItemIconSelectedColor ?? this.toolbarItemIconSelectedColor,
      toolbarItemSelectedBackgroundColor: toolbarItemSelectedBackgroundColor ??
          this.toolbarItemSelectedBackgroundColor,
      toolbarMenuBackgroundColor:
          toolbarMenuBackgroundColor ?? this.toolbarMenuBackgroundColor,
      toolbarMenuItemBackgroundColor:
          toolbarMenuItemBackgroundColor ?? this.toolbarMenuItemBackgroundColor,
      toolbarMenuItemSelectedBackgroundColor:
          toolbarMenuItemSelectedBackgroundColor ??
              this.toolbarMenuItemSelectedBackgroundColor,
      toolbarMenuIconColor: toolbarMenuIconColor ?? this.toolbarMenuIconColor,
      toolbarMenuIconDisabledColor:
          toolbarMenuIconDisabledColor ?? this.toolbarMenuIconDisabledColor,
      toolbarMenuIconSelectedColor:
          toolbarMenuIconSelectedColor ?? this.toolbarMenuIconSelectedColor,
      toolbarShadowColor: toolbarShadowColor ?? this.toolbarShadowColor,
    );
  }

  @override
  ToolbarColorExtension lerp(ToolbarColorExtension? other, double t) {
    if (other is! ToolbarColorExtension) {
      return this;
    }
    return ToolbarColorExtension(
      toolbarBackgroundColor:
          Color.lerp(toolbarBackgroundColor, other.toolbarBackgroundColor, t)!,
      toolbarItemIconColor:
          Color.lerp(toolbarItemIconColor, other.toolbarItemIconColor, t)!,
      toolbarItemIconDisabledColor: Color.lerp(
        toolbarItemIconDisabledColor,
        other.toolbarItemIconDisabledColor,
        t,
      )!,
      toolbarItemIconSelectedColor: Color.lerp(
        toolbarItemIconSelectedColor,
        other.toolbarItemIconSelectedColor,
        t,
      )!,
      toolbarItemSelectedBackgroundColor: Color.lerp(
        toolbarItemSelectedBackgroundColor,
        other.toolbarItemSelectedBackgroundColor,
        t,
      )!,
      toolbarMenuBackgroundColor: Color.lerp(
        toolbarMenuBackgroundColor,
        other.toolbarMenuBackgroundColor,
        t,
      )!,
      toolbarMenuItemBackgroundColor: Color.lerp(
        toolbarMenuItemBackgroundColor,
        other.toolbarMenuItemBackgroundColor,
        t,
      )!,
      toolbarMenuItemSelectedBackgroundColor: Color.lerp(
        toolbarMenuItemSelectedBackgroundColor,
        other.toolbarMenuItemSelectedBackgroundColor,
        t,
      )!,
      toolbarMenuIconColor:
          Color.lerp(toolbarMenuIconColor, other.toolbarMenuIconColor, t)!,
      toolbarMenuIconDisabledColor: Color.lerp(
        toolbarMenuIconDisabledColor,
        other.toolbarMenuIconDisabledColor,
        t,
      )!,
      toolbarMenuIconSelectedColor: Color.lerp(
        toolbarMenuIconSelectedColor,
        other.toolbarMenuIconSelectedColor,
        t,
      )!,
      toolbarShadowColor:
          Color.lerp(toolbarShadowColor, other.toolbarShadowColor, t)!,
    );
  }
}
