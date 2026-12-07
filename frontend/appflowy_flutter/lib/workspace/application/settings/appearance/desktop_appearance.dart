import 'package:appflowy/workspace/application/settings/appearance/base_appearance.dart';
import 'package:appflowy/workspace/application/settings/appearance/notion_control_themes.dart';
import 'package:flowy_infra/size.dart';
import 'package:flowy_infra/theme.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flutter/material.dart';

class DesktopAppearance extends BaseAppearance {
  @override
  ThemeData getThemeData(
    AppTheme appTheme,
    Brightness brightness,
    String fontFamily,
    String codeFontFamily,
  ) {
    assert(codeFontFamily.isNotEmpty);

    fontFamily = fontFamily.isEmpty ? defaultFontFamily : fontFamily;

    final isLight = brightness == Brightness.light;
    final theme = isLight ? appTheme.lightTheme : appTheme.darkTheme;

    final colorScheme = ColorScheme(
      brightness: brightness,
      primary: theme.primary,
      onPrimary: theme.onPrimary,
      primaryContainer: theme.main2,
      onPrimaryContainer: theme.onPrimary,
      // page title hover color
      secondary: theme.hoverBG1,
      onSecondary: theme.text,
      // setting value hover color
      secondaryContainer: theme.selector,
      onSecondaryContainer: theme.text,
      tertiary: theme.shader7,
      // Editor: toolbarColor
      onTertiary: theme.toolbarColor,
      tertiaryContainer: theme.questionBubbleBG,
      surface: theme.surface,
      // text&icon color when it is hovered
      onSurface: theme.text,
      onSurfaceVariant: theme.secondaryText,
      // grey hover color
      inverseSurface: theme.hoverBG3,
      onError: theme.onPrimary,
      error: theme.red,
      outline: theme.borderColor,
      outlineVariant: theme.divider,
      surfaceContainerHighest: theme.sidebarBg,
      shadow: theme.shadow,
    );

    final compactShape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(4));
    final controlText = getFontStyle(fontFamily: fontFamily, fontSize: 13,
      fontWeight: FontWeight.w500, fontColor: theme.text,);
    ButtonStyle controlStyle({bool primary = false, bool outlined = false}) {
      final foreground = primary ? theme.onPrimary : theme.text;
      return ButtonStyle(
        minimumSize: const WidgetStatePropertyAll(Size(0, 30)),
        padding: const WidgetStatePropertyAll(EdgeInsets.symmetric(horizontal: 10, vertical: 4)),
        textStyle: WidgetStatePropertyAll(controlText),
        shape: WidgetStatePropertyAll(compactShape),
        elevation: const WidgetStatePropertyAll(0),
        foregroundColor: WidgetStateProperty.resolveWith((states) =>
          states.contains(WidgetState.disabled) ? theme.hint : foreground,),
        backgroundColor: WidgetStateProperty.resolveWith((states) => primary
          ? (states.contains(WidgetState.disabled) ? theme.hoverBG1 : theme.primary)
          : Colors.transparent,),
        overlayColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.pressed) || states.contains(WidgetState.focused)) {
            return foreground.withValues(alpha: .14);
          }
          if (states.contains(WidgetState.hovered)) return foreground.withValues(alpha: .08);
          return Colors.transparent;
        }),
        side: outlined ? WidgetStatePropertyAll(BorderSide(color: theme.borderColor)) : null,
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      );
    }

    // Due to Desktop version has multiple themes, it relies on the current theme to build the ThemeData
    final controls = NotionControlThemes(colorScheme, mobile: false);
    return ThemeData(
      checkboxTheme: controls.checkbox,
      switchTheme: controls.toggle,
      chipTheme: controls.chip,
      radioTheme: controls.radio,
      snackBarTheme: controls.snackBar,
      progressIndicatorTheme: controls.progress,
      dividerTheme: DividerThemeData(color: colorScheme.outlineVariant, thickness: 1),
      visualDensity: VisualDensity.standard,
      useMaterial3: false,
      brightness: brightness,
      dialogBackgroundColor: theme.surface,
      textTheme: getTextTheme(
        fontFamily: fontFamily,
        fontColor: theme.text,
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: colorScheme.surface,
        elevation: 3,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8), side: BorderSide(color: colorScheme.outlineVariant)),
        titleTextStyle: controlText.copyWith(fontSize: 16, fontWeight: FontWeight.w600),
        contentTextStyle: controlText.copyWith(fontWeight: FontWeight.w400),
      ),
      textButtonTheme: TextButtonThemeData(style: controlStyle()),
      outlinedButtonTheme: OutlinedButtonThemeData(style: controlStyle(outlined: true)),
      filledButtonTheme: FilledButtonThemeData(style: controlStyle(primary: true)),
      elevatedButtonTheme: ElevatedButtonThemeData(style: controlStyle(primary: true)),
      popupMenuTheme: PopupMenuThemeData(
        color: theme.surface, elevation: 3,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6),
          side: BorderSide(color: theme.borderColor),),
        textStyle: controlText,
      ),
      inputDecorationTheme: InputDecorationTheme(
        labelStyle: controlText.copyWith(fontSize: 12, color: colorScheme.onSurfaceVariant, fontWeight: FontWeight.w400),
        hintStyle: controlText.copyWith(fontSize: 13, color: theme.hint, fontWeight: FontWeight.w400),
        errorStyle: controlText.copyWith(fontSize: 12, color: colorScheme.error),
        isDense: true,
        contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(4),
          borderSide: BorderSide(color: theme.borderColor),),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(4),
          borderSide: BorderSide(color: theme.borderColor),),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(4),
          borderSide: BorderSide(color: theme.primary, width: 1.5),),
      ),
      textSelectionTheme: TextSelectionThemeData(
        cursorColor: theme.main2,
        selectionHandleColor: theme.main2,
        selectionColor: theme.main2.withValues(alpha: 0.22),
      ),
      iconTheme: IconThemeData(color: theme.icon),
      tooltipTheme: TooltipThemeData(
        textStyle: getFontStyle(
          fontFamily: fontFamily,
          fontSize: FontSizes.s11,
          fontWeight: FontWeight.w400,
          fontColor: theme.surface,
        ),
      ),
      scaffoldBackgroundColor: theme.surface,
      scrollbarTheme: ScrollbarThemeData(
        thumbColor: WidgetStateProperty.resolveWith(
          (states) => states.any(scrollbarInteractiveStates.contains)
              ? theme.scrollbarHoverColor
              : theme.scrollbarColor,
        ),
        thickness: WidgetStateProperty.resolveWith((_) => 4.0),
        crossAxisMargin: 0.0,
        mainAxisMargin: 6.0,
        radius: Corners.s10Radius,
      ),
      materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
      //dropdown menu color
      canvasColor: theme.surface,
      dividerColor: theme.divider,
      hintColor: theme.hint,
      //action item hover color
      hoverColor: theme.hoverBG2,
      disabledColor: theme.shader4,
      highlightColor: theme.main1,
      indicatorColor: theme.main1,
      cardColor: theme.input,
      colorScheme: colorScheme,

      extensions: [
        AFThemeExtension(
          warning: theme.yellow,
          success: theme.green,
          tint1: theme.tint1,
          tint2: theme.tint2,
          tint3: theme.tint3,
          tint4: theme.tint4,
          tint5: theme.tint5,
          tint6: theme.tint6,
          tint7: theme.tint7,
          tint8: theme.tint8,
          tint9: theme.tint9,
          textColor: theme.text,
          secondaryTextColor: theme.secondaryText,
          strongText: theme.strongText,
          greyHover: theme.hoverBG1,
          greySelect: theme.bg3,
          lightGreyHover: theme.hoverBG3,
          toggleOffFill: theme.shader5,
          progressBarBGColor: theme.progressBarBGColor,
          toggleButtonBGColor: theme.toggleButtonBGColor,
          calendarWeekendBGColor: theme.calendarWeekendBGColor,
          gridRowCountColor: theme.gridRowCountColor,
          code: getFontStyle(
            fontFamily: codeFontFamily,
            fontColor: theme.text,
          ),
          callout: getFontStyle(
            fontFamily: fontFamily,
            fontSize: FontSizes.s11,
            fontColor: theme.text,
          ),
          calloutBGColor: theme.hoverBG3,
          tableCellBGColor: theme.surface,
          caption: getFontStyle(
            fontFamily: fontFamily,
            fontSize: FontSizes.s11,
            fontWeight: FontWeight.w400,
            fontColor: theme.hint,
          ),
          onBackground: theme.text,
          background: theme.surface,
          borderColor: theme.borderColor,
          scrollbarColor: theme.scrollbarColor,
          scrollbarHoverColor: theme.scrollbarHoverColor,
          lightIconColor: theme.lightIconColor,
          toolbarHoverColor: theme.toolbarHoverColor,
        ),
      ],
    );
  }
}
