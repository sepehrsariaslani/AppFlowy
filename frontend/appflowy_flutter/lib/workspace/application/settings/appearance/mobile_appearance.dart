// ThemeData in mobile
import 'package:appflowy/plugins/document/presentation/editor_plugins/mobile_toolbar_v3/aa_menu/_toolbar_theme.dart';
import 'package:appflowy/workspace/application/settings/appearance/base_appearance.dart';
import 'package:appflowy/workspace/application/settings/appearance/notion_control_themes.dart';
import 'package:flowy_infra/size.dart';
import 'package:flowy_infra/theme.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flutter/material.dart';

class MobileAppearance extends BaseAppearance {
  @override
  ThemeData getThemeData(
    AppTheme appTheme,
    Brightness brightness,
    String fontFamily,
    String codeFontFamily,
  ) {
    assert(codeFontFamily.isNotEmpty);

    final fontStyle = getFontStyle(
      fontFamily: fontFamily,
      fontSize: 16.0,
      fontWeight: FontWeight.w400,
    );

    final isLight = brightness == Brightness.light;
    final codeFontStyle = getFontStyle(fontFamily: codeFontFamily);

    final theme = isLight ? appTheme.lightTheme : appTheme.darkTheme;

    final colorTheme = ColorScheme(
      brightness: brightness,
      primary: theme.primary,
      onPrimary: theme.onPrimary,
      primaryContainer: theme.selector,
      onPrimaryContainer: theme.text,
      secondary: theme.sidebarBg,
      onSecondary: theme.text,
      secondaryContainer: theme.hoverBG3,
      onSecondaryContainer: theme.text,
      tertiary: theme.secondaryText,
      error: theme.red,
      onError: isLight ? Colors.white : const Color(0xFF191919),
      outline: theme.borderColor,
      outlineVariant: theme.divider,
      surface: theme.surface,
      onSurface: theme.text,
      onSurfaceVariant: theme.secondaryText,
      surfaceContainerHighest: theme.sidebarBg,
    );
    final hintColor = theme.hint;
    final onBackground = theme.text;
    final background = theme.surface;

    final controls = NotionControlThemes(colorTheme, mobile: true);
    return ThemeData(
      checkboxTheme: controls.checkbox,
      switchTheme: controls.toggle,
      chipTheme: controls.chip,
      radioTheme: controls.radio,
      snackBarTheme: controls.snackBar,
      progressIndicatorTheme: controls.progress,
      dividerTheme: DividerThemeData(color: colorTheme.outlineVariant, thickness: 1),
      useMaterial3: false,
      primaryColor: colorTheme.primary, //primary 100
      primaryColorLight: theme.tint9, //primary 80
      dividerColor: colorTheme.outline, //caption
      hintColor: hintColor,
      disabledColor: colorTheme.outline,
      scaffoldBackgroundColor: background,
      appBarTheme: AppBarTheme(
        toolbarHeight: 48.0,
        elevation: 0,
        foregroundColor: onBackground,
        backgroundColor: background,
        centerTitle: false,
        titleTextStyle: TextStyle(
          color: onBackground,
          fontSize: 17,
          fontFamily: fontStyle.fontFamily,
          fontWeight: FontWeight.w600,
          letterSpacing: 0.05,
        ),
        shadowColor: colorTheme.outlineVariant,
      ),
      // button
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ButtonStyle(
          minimumSize: const WidgetStatePropertyAll(Size(0, 48)),
          shape: const WidgetStatePropertyAll(RoundedRectangleBorder(borderRadius: BorderRadius.all(Radius.circular(6)))),
          elevation: WidgetStateProperty.all(0),
          textStyle: WidgetStateProperty.all(
            TextStyle(
              fontSize: 14,
              fontFamily: fontStyle.fontFamily,
              fontWeight: FontWeight.w600,
            ),
          ),
          shadowColor: WidgetStateProperty.all(null),
          foregroundColor: WidgetStateProperty.all(colorTheme.onPrimary),
          backgroundColor: WidgetStateProperty.resolveWith<Color>(
            (Set<WidgetState> states) {
              if (states.contains(WidgetState.disabled)) {
                return colorTheme.primary.withValues(alpha: 0.4);
              }
              return colorTheme.primary;
            },
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: ButtonStyle(
          textStyle: WidgetStateProperty.all(
            TextStyle(
              fontSize: 14,
              fontFamily: fontStyle.fontFamily,
              fontWeight: FontWeight.w500,
            ),
          ),
          foregroundColor: WidgetStateProperty.all(onBackground),
          backgroundColor: WidgetStateProperty.all(background),
          shape: WidgetStateProperty.all(
            RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
          ),
          side: WidgetStateProperty.all(
            BorderSide(color: colorTheme.outline, width: 0.5),
          ),
          padding: WidgetStateProperty.all(
            const EdgeInsets.symmetric(horizontal: 8, vertical: 12),
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: ButtonStyle(
          textStyle: WidgetStateProperty.all(fontStyle.copyWith(fontSize: 14, fontWeight: FontWeight.w500)),
          minimumSize: const WidgetStatePropertyAll(Size(0, 44)),
          shape: const WidgetStatePropertyAll(RoundedRectangleBorder(borderRadius: BorderRadius.all(Radius.circular(6)))),
        ),
      ),
      bottomSheetTheme: BottomSheetThemeData(backgroundColor: background,
        modalBackgroundColor: background, shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(12)),),),
      // text
      fontFamily: fontStyle.fontFamily,
      textTheme: TextTheme(
        displayLarge: TextStyle(
          color: colorTheme.primary,
          fontSize: 32,
          fontWeight: FontWeight.w700,
          height: 1.20,
          letterSpacing: 0.16,
        ),
        displayMedium: fontStyle.copyWith(
          color: onBackground,
          fontSize: 32,
          fontWeight: FontWeight.w600,
          height: 1.20,
          letterSpacing: 0.16,
        ),
        // H1 Semi 26
        displaySmall: fontStyle.copyWith(
          color: onBackground,
          fontWeight: FontWeight.w600,
          height: 1.10,
          letterSpacing: 0.13,
        ),
        // body2 14 Regular
        bodyMedium: fontStyle.copyWith(
          color: onBackground,
          fontWeight: FontWeight.w400,
          letterSpacing: 0.07,
        ),
        // Trash empty title
        labelLarge: fontStyle.copyWith(
          color: onBackground,
          fontSize: 22,
          fontWeight: FontWeight.w600,
          letterSpacing: -0.3,
        ),
        // setting item title
        labelMedium: fontStyle.copyWith(
          color: onBackground,
          fontSize: 18,
          fontWeight: FontWeight.w500,
        ),
        // setting group title
        labelSmall: fontStyle.copyWith(
          color: onBackground,
          fontSize: 16,
          fontWeight: FontWeight.w600,
          letterSpacing: 0.05,
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        contentPadding: const EdgeInsets.all(8),
        focusedBorder: OutlineInputBorder(
          borderSide: BorderSide(
            width: 2,
            color: colorTheme.primary,
          ),
          borderRadius: BorderRadius.all(Radius.circular(6)),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderSide: BorderSide(color: colorTheme.error),
          borderRadius: const BorderRadius.all(Radius.circular(6)),
        ),
        errorBorder: OutlineInputBorder(
          borderSide: BorderSide(color: colorTheme.error),
          borderRadius: const BorderRadius.all(Radius.circular(6)),
        ),
        enabledBorder: OutlineInputBorder(
          borderSide: BorderSide(
            color: colorTheme.outline,
          ),
          borderRadius: const BorderRadius.all(Radius.circular(6)),
        ),
      ),
      colorScheme: colorTheme,
      indicatorColor: theme.primary,
      cardColor: theme.input,
      canvasColor: theme.surface,
      hoverColor: theme.hoverBG2,
      iconTheme: IconThemeData(color: theme.icon),
      textSelectionTheme: TextSelectionThemeData(cursorColor: theme.primary,
        selectionHandleColor: theme.primary, selectionColor: theme.primary.withValues(alpha: 0.22),),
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
          code: codeFontStyle.copyWith(
            color: theme.text,
          ),
          callout: fontStyle.copyWith(
            fontSize: FontSizes.s11,
            color: theme.text,
          ),
          calloutBGColor: theme.hoverBG3,
          tableCellBGColor: theme.surface,
          caption: fontStyle.copyWith(
            fontSize: FontSizes.s11,
            fontWeight: FontWeight.w400,
            color: theme.hint,
          ),
          onBackground: onBackground,
          background: background,
          borderColor: theme.borderColor,
          scrollbarColor: theme.scrollbarColor,
          scrollbarHoverColor: theme.scrollbarHoverColor,
          lightIconColor: theme.lightIconColor,
          toolbarHoverColor: theme.toolbarHoverColor,
        ),
        ToolbarColorExtension.fromColorScheme(colorTheme),
      ],
    );
  }
}
