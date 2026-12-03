import 'package:flutter/material.dart';
import 'theme.dart';

/// Bridges an already validated legacy appearance into the semantic tokens.
/// The caller keeps the default palette unchanged; non-default themes keep
/// typography, spacing, status colors and badges from the base design system.
/// No additional theme file format or persistence is introduced.
AppFlowyThemeData adaptMaterialTheme(AppFlowyThemeData base, ThemeData material) {
  final colors = material.colorScheme;
  final surface = Color.alphaBlend(colors.surface, base.surfaceColorScheme.primary);
  final text = readableTagForeground(surface, surface, colors.onSurface);
  final secondary = readableTagForeground(surface, surface, colors.onSurfaceVariant);
  final accent = Color.alphaBlend(colors.primary, surface);
  final accentHover = Color.alphaBlend(text.withValues(alpha: .08), accent);
  final onFill = readableTagForeground(accent, surface, colors.onPrimary);
  final action = readableSemanticForeground(surface, surface, accent);
  Color readableStatus(Color preferred) =>
      readableSemanticForeground(surface, surface, preferred);
  final hover = text.withValues(alpha: .06);
  final hoverStrong = text.withValues(alpha: .12);
  final surfaceHover = Color.alphaBlend(hover, surface);
  final textBase = base.textColorScheme;
  final icons = base.iconColorScheme;
  final borders = base.borderColorScheme;
  final fill = base.fillColorScheme;
  final surfaces = base.surfaceColorScheme;
  return AppFlowyThemeData(
    textStyle: base.textStyle,
    borderRadius: base.borderRadius,
    spacing: base.spacing,
    shadow: base.shadow,
    brandColorScheme: base.brandColorScheme,
    badgeColorScheme: base.badgeColorScheme,
    otherColorsColorScheme: base.otherColorsColorScheme,
    textColorScheme: AppFlowyTextColorScheme(
      primary: text, secondary: secondary, tertiary: secondary,
      quaternary: textBase.quaternary, onFill: onFill,
      action: action, actionHover: action,
      info: readableStatus(textBase.info), infoHover: readableStatus(textBase.infoHover),
      success: readableStatus(textBase.success), successHover: readableStatus(textBase.successHover),
      warning: readableStatus(textBase.warning), warningHover: readableStatus(textBase.warningHover),
      error: readableStatus(textBase.error), errorHover: readableStatus(textBase.errorHover),
      featured: readableStatus(textBase.featured), featuredHover: readableStatus(textBase.featuredHover),
    ),
    iconColorScheme: AppFlowyIconColorScheme(
      primary: text, secondary: secondary, tertiary: secondary,
      quaternary: icons.quaternary, onFill: onFill,
      featuredThick: icons.featuredThick, featuredThickHover: icons.featuredThickHover,
      infoThick: icons.infoThick, infoThickHover: icons.infoThickHover,
      successThick: icons.successThick, successThickHover: icons.successThickHover,
      warningThick: icons.warningThick, warningThickHover: icons.warningThickHover,
      errorThick: icons.errorThick, errorThickHover: icons.errorThickHover,
    ),
    borderColorScheme: AppFlowyBorderColorScheme(
      primary: colors.outline, primaryHover: secondary,
      secondary: text, secondaryHover: text,
      tertiary: borders.tertiary, tertiaryHover: borders.tertiaryHover,
      themeThick: action, themeThickHover: action,
      infoThick: borders.infoThick, infoThickHover: borders.infoThickHover,
      successThick: borders.successThick, successThickHover: borders.successThickHover,
      warningThick: borders.warningThick, warningThickHover: borders.warningThickHover,
      errorThick: borders.errorThick, errorThickHover: borders.errorThickHover,
      featuredThick: borders.featuredThick, featuredThickHover: borders.featuredThickHover,
    ),
    fillColorScheme: AppFlowyFillColorScheme(
      primary: surfaceHover, primaryHover: Color.alphaBlend(hoverStrong, surface),
      secondary: Color.alphaBlend(hoverStrong, surface), secondaryHover: Color.alphaBlend(text.withValues(alpha: .18), surface),
      tertiary: secondary, tertiaryHover: text,
      quaternary: fill.quaternary, quaternaryHover: fill.quaternaryHover,
      content: Colors.transparent, contentHover: hover,
      contentVisible: hover, contentVisibleHover: hoverStrong,
      themeThick: accent, themeThickHover: accentHover,
      themeSelect: accent.withValues(alpha: .15), textSelect: accent.withValues(alpha: .20),
      infoLight: fill.infoLight, infoLightHover: fill.infoLightHover,
      infoThick: fill.infoThick, infoThickHover: fill.infoThickHover,
      successLight: fill.successLight, successLightHover: fill.successLightHover,
      warningLight: fill.warningLight, warningLightHover: fill.warningLightHover,
      errorLight: fill.errorLight, errorLightHover: fill.errorLightHover,
      errorThick: fill.errorThick, errorThickHover: fill.errorThickHover,
      errorSelect: fill.errorSelect,
      featuredLight: fill.featuredLight, featuredLightHover: fill.featuredLightHover,
      featuredThick: fill.featuredThick, featuredThickHover: fill.featuredThickHover,
    ),
    surfaceColorScheme: AppFlowySurfaceColorScheme(
      primary: surface, primaryHover: surfaceHover,
      layer01: surface, layer01Hover: surfaceHover,
      layer02: surface, layer02Hover: surfaceHover,
      layer03: surface, layer03Hover: surfaceHover,
      layer04: surface, layer04Hover: surfaceHover,
      inverse: surfaces.inverse, secondary: surfaces.secondary, overlay: surfaces.overlay,
    ),
    backgroundColorScheme: AppFlowyBackgroundColorScheme(primary: surface),
    surfaceContainerColorScheme: AppFlowySurfaceContainerColorScheme(
      layer01: surfaceHover,
      layer02: Color.alphaBlend(hoverStrong, surface),
      layer03: Color.alphaBlend(text.withValues(alpha: .18), surface),
    ),
  );
}
