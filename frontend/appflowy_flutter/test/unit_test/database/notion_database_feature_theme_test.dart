import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('database theme preserves semantic colors and font in both modes',
      (tester) async {
    tester.view.physicalSize = const Size(1200, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    for (final brightness in Brightness.values) {
      final original = ThemeData(
        brightness: brightness,
        platform: TargetPlatform.macOS,
        fontFamily: 'Peyda',
      );
      late ThemeData compact;
      await tester.pumpWidget(MaterialApp(
        theme: original,
        home: Builder(builder: (context) {
          compact = databaseFeatureTheme(context);
          return const SizedBox.shrink();
        },),
      ),);
      expect(compact.colorScheme, original.colorScheme);
      expect(compact.dialogTheme.backgroundColor, original.colorScheme.surface);
      expect(compact.textTheme.bodyMedium?.fontFamily,
          original.textTheme.bodyMedium?.fontFamily,);
      expect(compact.textTheme.bodyMedium?.fontSize, 13);
      expect(compact.listTileTheme.minTileHeight, 32);
      expect(compact.textButtonTheme.style?.minimumSize?.resolve({})?.height, 32);
    }
  });

  testWidgets('mobile keeps larger targets even in a wide viewport',
      (tester) async {
    tester.view.physicalSize = const Size(1000, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    late ThemeData compact;
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData(platform: TargetPlatform.iOS),
      home: Builder(builder: (context) {
        compact = databaseFeatureTheme(context);
        return const SizedBox.shrink();
      },),
    ),);
    expect(compact.listTileTheme.minTileHeight, 44);
    expect(compact.textButtonTheme.style?.minimumSize?.resolve({})?.height, 44);
    expect(compact.textButtonTheme.style?.tapTargetSize,
        MaterialTapTargetSize.padded,);
  });

  testWidgets('shared dialog preserves RTL and returns selected result',
      (tester) async {
    String? result;
    await tester.pumpWidget(MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Builder(builder: (context) => Scaffold(
          body: TextButton(
            onPressed: () async {
              result = await showDatabaseFeatureDialog<String>(
                context: context,
                builder: (context) => AlertDialog(
                  title: const Text('تنظیمات'),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(context, 'saved'),
                      child: const Text('ذخیره'),
                    ),
                  ],
                ),
              );
            },
            child: const Text('باز کردن'),
          ),
        ),),
      ),
    ),);
    await tester.tap(find.text('باز کردن'));
    await tester.pumpAndSettle();
    final dialog = tester.element(find.byType(AlertDialog));
    expect(Directionality.of(dialog), TextDirection.rtl);
    expect(Theme.of(dialog).textTheme.bodyMedium?.fontSize, 13);
    await tester.tap(find.text('ذخیره'));
    await tester.pumpAndSettle();
    expect(result, 'saved');
  });
}
