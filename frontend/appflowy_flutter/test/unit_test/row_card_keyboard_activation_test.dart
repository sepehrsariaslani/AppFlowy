import 'dart:ui' show PointerDeviceKind, SemanticsAction, SemanticsFlag;

import 'package:appflowy/plugins/database/widgets/card/container/accessory.dart';
import 'package:appflowy/plugins/database/widgets/card/container/card_container.dart';
import 'package:appflowy/plugins/database/widgets/card/container/mobile_row_card_tap_target.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('row cards expose a button and activate with Enter and Space',
      (tester) async {
    final semantics = tester.ensureSemantics();
    addTearDown(semantics.dispose);
    var activationCount = 0;

    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(platform: TargetPlatform.macOS),
        home: Scaffold(
          body: RowCardContainer(
            child: const Text('List row'),
            onTap: (_) => activationCount++,
            openAccessory: (_) {},
            accessories: const [],
          ),
        ),
      ),
    );

    final row = tester.getSemantics(find.text('List row')).getSemanticsData();
    expect(row.label, 'List row');
    expect(row.hasFlag(SemanticsFlag.isButton), isTrue);
    expect(row.hasAction(SemanticsAction.tap), isTrue);

    await tester.sendKeyEvent(LogicalKeyboardKey.tab);
    await tester.pump();
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pump();
    expect(activationCount, 1);

    await tester.sendKeyEvent(LogicalKeyboardKey.space);
    await tester.pump();
    expect(activationCount, 2);
  });

  testWidgets('card actions align to logical end in RTL', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Center(
            child: SizedBox(
              width: 300,
              height: 60,
              child: Directionality(
                textDirection: TextDirection.rtl,
                child: RowCardContainer(
                  child: const Text('List row'),
                  onTap: (_) {},
                  openAccessory: (_) {},
                  accessories: const [_TestCardAccessory()],
                ),
              ),
            ),
          ),
        ),
      ),
    );

    final rowRect = tester.getRect(find.byType(RowCardContainer));
    final mouse = await tester.createGesture(kind: PointerDeviceKind.mouse);
    await mouse.addPointer(location: rowRect.center);
    await mouse.moveTo(rowRect.center);
    await tester.pump();

    final accessoryRect = tester.getRect(find.byType(CardAccessoryContainer));
    expect(accessoryRect.left, closeTo(rowRect.left + 7, 1));
  });

  testWidgets('mobile row exposes a button role with its existing tap action',
      (tester) async {
    final semantics = tester.ensureSemantics();
    addTearDown(semantics.dispose);
    var activationCount = 0;

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: MobileRowCardTapTarget(
            onTap: () => activationCount++,
            child: const Text('Mobile List row'),
          ),
        ),
      ),
    );

    final row =
        tester.getSemantics(find.text('Mobile List row')).getSemanticsData();
    expect(row.label, 'Mobile List row');
    expect(row.hasFlag(SemanticsFlag.isButton), isTrue);
    expect(row.hasAction(SemanticsAction.tap), isTrue);

    await tester.tap(find.text('Mobile List row'));
    await tester.pump();
    expect(activationCount, 1);
  });
}

class _TestCardAccessory extends StatelessWidget with CardAccessory {
  const _TestCardAccessory();

  @override
  AccessoryType get type => AccessoryType.edit;

  @override
  Widget build(BuildContext context) => const Icon(Icons.edit);
}
