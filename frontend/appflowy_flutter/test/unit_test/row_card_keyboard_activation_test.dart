import 'package:appflowy/plugins/database/widgets/card/container/card_container.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('row cards expose a button and activate with Enter and Space',
      (tester) async {
    final semantics = SemanticsTester(tester);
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

    expect(
      semantics,
      includesNodeWith(label: 'List row', isButton: true, hasTapAction: true),
    );

    await tester.sendKeyEvent(LogicalKeyboardKey.tab);
    await tester.pump();
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pump();
    expect(activationCount, 1);

    await tester.sendKeyEvent(LogicalKeyboardKey.space);
    await tester.pump();
    expect(activationCount, 2);
  });
}
