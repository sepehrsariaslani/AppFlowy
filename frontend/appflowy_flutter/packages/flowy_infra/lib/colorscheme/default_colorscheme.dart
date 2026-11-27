import 'package:flutter/material.dart';

import 'colorscheme.dart';

class ColorSchemeConstants {
  static const white = Color(0xFFFFFFFF);
  static const lightHover = Color(0xFFEFEEEB);
  static const lightSelector = Color(0xFFE9F1FA);
  static const lightBg1 = Color(0xFFF7F7F5);
  static const lightBg2 = Color(0x0D37352F);
  static const lightShader1 = Color(0xFF37352F);
  static const lightShader3 = Color(0xFF706D68);
  static const lightShader5 = Color(0xFFE3E1DE);
  static const lightShader6 = Color(0xFFEFEEEB);
  static const lightMain1 = Color(0xFF1B6DC2);
  static const lightTint9 = Color(0xFFE7F3F8);
  static const darkShader1 = Color(0xFF191919);
  static const darkShader2 = Color(0xFF191919);
  static const darkShader3 = Color(0xFF303030);
  static const darkShader5 = Color(0xFFE6E5E2);
  static const darkShader6 = Color(0xFFF0EFED);
  static const darkMain1 = Color(0xFF65AAF0);
  static const darkMain2 = Color(0xFF65AAF0);
  static const darkInput = Color(0xFF252525);
  static const lightBorderColor = Color(0xFFE3E1DE);
  static const darkBorderColor = Color(0xFF373737);
}

class DefaultColorScheme extends FlowyColorScheme {
  const DefaultColorScheme.light()
      : super(
          surface: ColorSchemeConstants.white,
          hover: ColorSchemeConstants.lightHover,
          selector: ColorSchemeConstants.lightSelector,
          red: const Color(0xFFB4453D),
          yellow: const Color(0xFF9C591E),
          green: const Color(0xFF397653),
          shader1: ColorSchemeConstants.lightShader1,
          shader2: const Color(0xFF575550),
          shader3: ColorSchemeConstants.lightShader3,
          shader4: const Color(0xFFB9B7B3),
          shader5: ColorSchemeConstants.lightShader5,
          shader6: ColorSchemeConstants.lightShader6,
          shader7: ColorSchemeConstants.lightShader1,
          bg1: ColorSchemeConstants.lightBg1,
          bg2: ColorSchemeConstants.lightBg2,
          bg3: const Color(0xFFE5E3E0),
          bg4: const Color(0xFF37352F),
          tint1: const Color(0xFFF2E7FA),
          tint2: const Color(0xFFF8E6EE),
          tint3: const Color(0xFFFBE4E4),
          tint4: const Color(0xFFFAEBDD),
          tint5: const Color(0xFFFBF3DB),
          tint6: const Color(0xFFF3F0DA),
          tint7: const Color(0xFFEDF3EC),
          tint8: const Color(0xFFE5F0E9),
          tint9: ColorSchemeConstants.lightTint9,
          main1: ColorSchemeConstants.lightMain1,
          main2: const Color(0xFF1B6DC2),
          shadow: const Color.fromRGBO(0, 0, 0, 0.15),
          sidebarBg: ColorSchemeConstants.lightBg1,
          divider: ColorSchemeConstants.lightShader6,
          topbarBg: ColorSchemeConstants.white,
          icon: ColorSchemeConstants.lightShader1,
          text: ColorSchemeConstants.lightShader1,
          secondaryText: const Color(0xFF706D68),
          strongText: const Color(0xFF191919),
          input: ColorSchemeConstants.white,
          hint: ColorSchemeConstants.lightShader3,
          primary: ColorSchemeConstants.lightMain1,
          onPrimary: ColorSchemeConstants.white,
          hoverBG1: ColorSchemeConstants.lightBg2,
          hoverBG2: ColorSchemeConstants.lightHover,
          hoverBG3: ColorSchemeConstants.lightShader6,
          hoverFG: ColorSchemeConstants.lightShader1,
          questionBubbleBG: ColorSchemeConstants.lightSelector,
          progressBarBGColor: ColorSchemeConstants.lightTint9,
          toolbarColor: ColorSchemeConstants.lightShader1,
          toggleButtonBGColor: ColorSchemeConstants.lightShader5,
          calendarWeekendBGColor: const Color(0xFFFAFAF9),
          gridRowCountColor: ColorSchemeConstants.lightShader1,
          borderColor: ColorSchemeConstants.lightBorderColor,
          scrollbarColor: const Color(0x3F171717),
          scrollbarHoverColor: const Color(0x7F171717),
          lightIconColor: const Color(0xFF706D68),
          toolbarHoverColor: const Color(0xFFEFEEEB),
        );

  const DefaultColorScheme.dark()
      : super(
          surface: const Color(0xFF191919),
          hover: const Color(0xFF2F2F2F),
          selector: const Color(0xFF303030),
          red: const Color(0xFFEE8B85),
          yellow: const Color(0xFFE1C46D),
          green: const Color(0xFF83BD96),
          shader1: ColorSchemeConstants.darkShader1,
          shader2: ColorSchemeConstants.darkShader2,
          shader3: ColorSchemeConstants.darkShader3,
          shader4: const Color(0xFF777570),
          shader5: ColorSchemeConstants.darkShader5,
          shader6: ColorSchemeConstants.darkShader6,
          shader7: ColorSchemeConstants.white,
          bg1: const Color(0xFF202020),
          bg2: const Color(0xFF303030),
          bg3: const Color(0xFF303030),
          bg4: const Color(0xFF373737),
          tint1: const Color(0xFF3C2E48),
          tint2: const Color(0xFF442F3B),
          tint3: const Color(0xFF482E2D),
          tint4: const Color(0xFF473526),
          tint5: const Color(0xFF443A24),
          tint6: const Color(0xFF393B28),
          tint7: const Color(0xFF2D3B30),
          tint8: const Color(0xFF233C35),
          tint9: const Color(0xFF22374A),
          main1: ColorSchemeConstants.darkMain2,
          main2: const Color(0xFF65AAF0),
          shadow: const Color(0xFF101010),
          sidebarBg: const Color(0xFF202020),
          divider: ColorSchemeConstants.darkShader3,
          topbarBg: const Color(0xFF191919),
          icon: const Color(0xFFB9B7B3),
          text: ColorSchemeConstants.darkShader5,
          secondaryText: const Color(0xFFADA9A3),
          strongText: Colors.white,
          input: ColorSchemeConstants.darkInput,
          hint: const Color(0xFF9D9A95),
          primary: ColorSchemeConstants.darkMain2,
          onPrimary: ColorSchemeConstants.darkShader1,
          hoverBG1: const Color(0xFF2A2A2A),
          hoverBG2: const Color(0xFF303030),
          hoverBG3: ColorSchemeConstants.darkShader3,
          hoverFG: const Color(0xFFE6E5E2),
          questionBubbleBG: const Color(0xFF252525),
          progressBarBGColor: const Color(0xFF303030),
          toolbarColor: const Color(0xFF252525),
          toggleButtonBGColor: const Color(0xFF575550),
          calendarWeekendBGColor: ColorSchemeConstants.darkShader1,
          gridRowCountColor: ColorSchemeConstants.darkShader5,
          borderColor: ColorSchemeConstants.darkBorderColor,
          scrollbarColor: const Color(0x40FFFFFF),
          scrollbarHoverColor: const Color(0x80FFFFFF),
          lightIconColor: const Color(0xFFADA9A3),
          toolbarHoverColor: const Color(0xFF303030),
        );
}
