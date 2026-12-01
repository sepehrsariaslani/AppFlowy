import 'package:appflowy/mobile/presentation/setting/widgets/mobile_setting_trailing.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'test_material_app.dart';

void main() {
  testWidgets('mobile settings navigation arrow follows text direction',
      (tester) async {
    Widget buildTrailing(TextDirection direction) {
      return AppFlowyTheme(
        data: AppFlowyDefaultTheme().light(),
        child: Directionality(
          textDirection: direction,
          child: const MobileSettingTrailing(text: 'Value'),
        ),
      );
    }

    await tester.pumpWidget(
      WidgetTestApp(child: buildTrailing(TextDirection.ltr)),
    );
    expect(
      tester.widget<RotatedBox>(find.byType(RotatedBox)).quarterTurns,
      0,
    );

    await tester.pumpWidget(
      WidgetTestApp(child: buildTrailing(TextDirection.rtl)),
    );
    expect(
      tester.widget<RotatedBox>(find.byType(RotatedBox)).quarterTurns,
      2,
    );
  });
}
