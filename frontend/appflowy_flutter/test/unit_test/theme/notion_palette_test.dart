import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:flowy_infra/colorscheme/default_colorscheme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

double contrast(Color a, Color b) {
  final x = a.computeLuminance(), y = b.computeLuminance();
  return x > y ? (x + .05) / (y + .05) : (y + .05) / (x + .05);
}

void main() {
  test('default Notion-inspired surfaces and readable foregrounds', () {
    const light = DefaultColorScheme.light();
    const dark = DefaultColorScheme.dark();
    expect(light.surface, const Color(0xFFFFFFFF));
    expect(light.sidebarBg, const Color(0xFFF7F7F5));
    expect(dark.surface, const Color(0xFF191919));
    expect(dark.sidebarBg, const Color(0xFF202020));
    for (final scheme in [light, dark]) {
      expect(contrast(scheme.text, scheme.surface), greaterThanOrEqualTo(4.5));
      expect(contrast(scheme.secondaryText, scheme.surface), greaterThanOrEqualTo(4.5));
      expect(contrast(scheme.onPrimary, scheme.primary), greaterThanOrEqualTo(4.5));
    }
  });

  test('modern design tokens share document canvas colors', () {
    final theme = AppFlowyDefaultTheme();
    expect(theme.light().backgroundColorScheme.primary, const Color(0xFFFFFFFF));
    expect(theme.dark().backgroundColorScheme.primary, const Color(0xFF191919));
  });
}
