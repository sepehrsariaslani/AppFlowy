import 'package:appflowy/workspace/presentation/settings/shared/settings_radio_select.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'test_material_app.dart';

void main() {
  testWidgets('settings radio options expose accessible 44dp controls',
      (tester) async {
    final semantics = SemanticsTester(tester);
    addTearDown(semantics.dispose);
    String? selectedValue;

    await tester.pumpWidget(
      WidgetTestApp(
        child: SettingsRadioSelect<String>(
          items: const [
            SettingsRadioItem(
              value: 'ltr',
              label: 'Left to right',
              isSelected: false,
            ),
            SettingsRadioItem(
              value: 'rtl',
              label: 'Right to left',
              isSelected: true,
            ),
          ],
          onChanged: (item) => selectedValue = item.value,
        ),
      ),
    );

    final rtlOption = find.ancestor(
      of: find.text('Right to left'),
      matching: find.byType(InkWell),
    );
    expect(tester.getSize(rtlOption).height, greaterThanOrEqualTo(44));
    expect(
      semantics,
      includesNodeWith(
        label: 'Right to left',
        isChecked: true,
        isInMutuallyExclusiveGroup: true,
        hasTapAction: true,
      ),
    );

    await tester.tap(find.text('Left to right'));
    await tester.pump();
    expect(selectedValue, 'ltr');
  });
}
