import 'package:appflowy/mobile/presentation/base/animated_gesture.dart';
import 'package:appflowy/mobile/presentation/widgets/flowy_option_tile.dart';
import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  Widget host(Widget child, {bool reducedMotion = false, double scale = 1}) =>
      MaterialApp(
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
            disableAnimations: reducedMotion,
            textScaler: TextScaler.linear(scale),
          ),
          child: child!,
        ),
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(body: Center(child: SizedBox(width: 240, child: child))),
        ),
      );

  testWidgets('animated gesture resets on cancel and respects reduced motion',
      (tester) async {
    var taps = 0;
    Widget control() => AnimatedGestureDetector(
      feedback: false,
      onTapUp: () => taps++,
      child: const SizedBox(width: 100, height: 44, child: Text('عملیات')),
    );
    await tester.pumpWidget(host(control()));
    final gesture = await tester.startGesture(tester.getCenter(find.text('عملیات')));
    await tester.pump(const Duration(milliseconds: 150));
    expect(tester.widget<AnimatedScale>(find.byType(AnimatedScale)).scale, lessThan(1));
    await gesture.cancel();
    await tester.pumpAndSettle();
    expect(tester.widget<AnimatedScale>(find.byType(AnimatedScale)).scale, 1);
    expect(taps, 0);
    await tester.pumpWidget(host(control(), reducedMotion: true));
    final next = await tester.startGesture(tester.getCenter(find.text('عملیات')));
    await tester.pump(const Duration(milliseconds: 150));
    expect(tester.widget<AnimatedScale>(find.byType(AnimatedScale)).scale, 1);
    await next.up();
    expect(taps, 1);
  });

  testWidgets('disabled option toggle cannot change and retains selected state',
      (tester) async {
    var changes = 0;
    final tile = FlowyOptionTile.toggle(
      text: 'نمایش',
      isSelected: true,
      enable: false,
      onValueChanged: (_) => changes++,
    );
    await tester.pumpWidget(host(tile));
    expect(tile.isSelected, isTrue);
    final control = tester.widget<CupertinoSwitch>(find.byType(CupertinoSwitch));
    expect(control.value, isTrue);
    expect(control.onChanged, isNull);
    await tester.tap(find.text('نمایش'), warnIfMissed: false);
    await tester.pump();
    expect(changes, 0);
  });

  testWidgets('disabled option text field cannot autofocus or edit',
      (tester) async {
    final controller = TextEditingController();
    await tester.pumpWidget(host(FlowyOptionTile.textField(
      controller: controller, autofocus: true, enable: false,
    ),),);
    final field = tester.widget<TextField>(find.byType(TextField));
    expect(field.enabled, isFalse);
    expect(field.autofocus, isFalse);
    await tester.pumpWidget(host(const SizedBox()));
    controller.dispose();
  });
}
