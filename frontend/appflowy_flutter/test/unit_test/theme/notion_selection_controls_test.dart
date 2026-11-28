import 'package:appflowy/workspace/application/settings/appearance/notion_control_themes.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('selection controls use semantic colors and platform tap targets', () {
    for (final colors in [const ColorScheme.light(), const ColorScheme.dark()]) {
      final desktop = NotionControlThemes(colors, mobile: false);
      final mobile = NotionControlThemes(colors, mobile: true);
      expect(desktop.checkbox.fillColor!.resolve({WidgetState.selected}), colors.primary);
      expect(desktop.radio.fillColor!.resolve({WidgetState.disabled}), isNot(colors.primary));
      expect(mobile.toggle.materialTapTargetSize, MaterialTapTargetSize.padded);
      expect(desktop.checkbox.materialTapTargetSize, MaterialTapTargetSize.shrinkWrap);
      expect(desktop.snackBar.backgroundColor, colors.onSurface);
    }
  });
}
