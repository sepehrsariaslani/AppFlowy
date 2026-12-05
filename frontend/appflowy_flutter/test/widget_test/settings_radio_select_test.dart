import 'dart:ui' show SemanticsAction, SemanticsFlag;

import 'package:appflowy/workspace/presentation/settings/shared/settings_radio_select.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'test_material_app.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() async {
    SharedPreferences.setMockInitialValues({});
    await EasyLocalization.ensureInitialized();
  });

  testWidgets('settings radio options expose accessible 44dp controls',
      (tester) async {
    final semantics = tester.ensureSemantics();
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

    await tester.pumpAndSettle();

    final rtlOption = find.ancestor(
      of: find.text('Right to left'),
      matching: find.byType(InkWell),
    );
    expect(tester.getSize(rtlOption).height, greaterThanOrEqualTo(44));
    final rtlSemantics = tester.getSemantics(rtlOption).getSemanticsData();
    expect(rtlSemantics.label, 'Right to left');
    expect(rtlSemantics.hasFlag(SemanticsFlag.hasCheckedState), isTrue);
    expect(rtlSemantics.hasFlag(SemanticsFlag.isChecked), isTrue);
    expect(rtlSemantics.hasFlag(SemanticsFlag.isInMutuallyExclusiveGroup), isTrue);
    expect(rtlSemantics.hasAction(SemanticsAction.tap), isTrue);

    await tester.tap(find.text('Left to right'));
    await tester.pump();
    expect(selectedValue, 'ltr');
  });
}
