import 'package:appflowy/workspace/presentation/home/menu/view/draggable_view_item.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('sidebar drag feedback follows light and dark theme tokens',
      (tester) async {
    final light = AppFlowyDefaultTheme().light();
    final dark = AppFlowyDefaultTheme().dark();

    Future<void> pump(AppFlowyThemeData theme) => tester.pumpWidget(
          MaterialApp(
            home: AppFlowyTheme(
              data: theme,
              child: const Scaffold(
                body: SidebarViewDragFeedback(child: Text('Page')),
              ),
            ),
          ),
        );

    await pump(light);
    var feedback = tester.widget<Container>(
      find.byKey(const ValueKey('sidebar-view-drag-feedback')),
    );
    var decoration = feedback.decoration! as BoxDecoration;
    expect(decoration.color, light.surfaceColorScheme.primary);
    expect(decoration.borderRadius,
        BorderRadius.circular(light.borderRadius.m),);

    await pump(dark);
    feedback = tester.widget<Container>(
      find.byKey(const ValueKey('sidebar-view-drag-feedback')),
    );
    decoration = feedback.decoration! as BoxDecoration;
    expect(decoration.color, dark.surfaceColorScheme.primary);
    expect(decoration.borderRadius,
        BorderRadius.circular(dark.borderRadius.m),);
  });
}
