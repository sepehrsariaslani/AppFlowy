import 'package:appflowy/workspace/application/settings/appearance/desktop_appearance.dart';
import 'package:flowy_infra/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('desktop buttons have compact geometry and preserve primary semantics', () {
    for (final brightness in Brightness.values) {
      final theme = DesktopAppearance().getThemeData(
        AppTheme.fallback, brightness, 'Peyda', 'RobotoMono',);
      final style = theme.filledButtonTheme.style!;
      expect(style.minimumSize!.resolve({})!.height, 30);
      expect(style.backgroundColor!.resolve({}), theme.colorScheme.primary);
      expect(style.foregroundColor!.resolve({}), theme.colorScheme.onPrimary);
      expect(style.backgroundColor!.resolve({WidgetState.disabled}),
        isNot(theme.colorScheme.primary),);
      expect(theme.textTheme.displayLarge!.height!, lessThan(2));
    }
  });
}
