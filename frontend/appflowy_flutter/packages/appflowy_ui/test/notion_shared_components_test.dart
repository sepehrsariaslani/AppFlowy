import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

enum _Choice with AFDropDownMenuMixin {
  first('First'),
  second('Second'),
  third('Third');

  const _Choice(this.label);
  @override
  final String label;
}

void main() {
  Widget host(Widget child, {bool dark = false, bool rtl = false}) => MaterialApp(
        theme: ThemeData(platform: TargetPlatform.android),
        home: AppFlowyTheme(
          data: dark
              ? AppFlowyDefaultTheme().dark(fontFamily: 'Peyda')
              : AppFlowyDefaultTheme().light(fontFamily: 'Peyda'),
          child: Directionality(
            textDirection: rtl ? TextDirection.rtl : TextDirection.ltr,
            child: Scaffold(body: Center(child: child)),
          ),
        ),
      );

  testWidgets('base button handles keyboard and does not activate disabled',
      (tester) async {
    var count = 0;
    Widget button({bool disabled = false, VoidCallback? callback}) =>
        AFBaseButton(
          onTap: callback,
          disabled: disabled,
          autofocus: true,
          padding: const EdgeInsets.all(8),
          borderRadius: 4,
          builder: (_, hovering, disabled) => Text(disabled ? 'Disabled' : 'Go'),
        );
    await tester.pumpWidget(host(button(callback: () => count++)));
    await tester.pumpAndSettle();
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    expect(count, 1);
    await tester.sendKeyEvent(LogicalKeyboardKey.space);
    expect(count, 2);
    await tester.pumpWidget(host(button(disabled: true, callback: () => count++)));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Disabled'));
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    expect(count, 2);
    await tester.pumpWidget(host(button()));
    await tester.pumpAndSettle();
    expect(find.text('Disabled'), findsOneWidget);
  });

  testWidgets('controlled popover opens on first frame and swaps controllers',
      (tester) async {
    Widget popover({bool? visible, AFPopoverController? controller}) => AFPopover(
          visible: visible,
          controller: controller,
          popover: (_) => const Text('Panel'),
          child: const Text('Anchor'),
        );
    await tester.pumpWidget(host(popover(visible: true)));
    await tester.pumpAndSettle();
    expect(find.text('Panel'), findsOneWidget);
    final controller = AFPopoverController();
    await tester.pumpWidget(host(popover(controller: controller)));
    await tester.pumpAndSettle();
    expect(find.text('Panel'), findsNothing);
    controller.show();
    await tester.pumpAndSettle();
    expect(find.text('Panel'), findsOneWidget);
    await tester.pumpWidget(host(const SizedBox()));
    controller.dispose();
  });

  testWidgets('text field replaces external controllers without disposing them',
      (tester) async {
    final first = TextEditingController(text: 'First');
    final second = TextEditingController(text: 'دوم');
    await tester.pumpWidget(host(AFTextField(controller: first)));
    await tester.pumpWidget(host(AFTextField(controller: second)));
    expect(find.text('دوم'), findsOneWidget);
    first.text = 'Still alive';
    await tester.pumpWidget(host(const AFTextField()));
    expect(find.text('دوم'), findsOneWidget);
    second.text = 'Still alive';
    await tester.pumpWidget(host(const SizedBox()));
    first.dispose();
    second.dispose();
  });
  testWidgets('shared button requests mobile touch target in dark RTL',
      (tester) async {
    await tester.pumpWidget(host(
      AFBaseButton(
        onTap: () {},
        padding: EdgeInsets.zero,
        borderRadius: 4,
        builder: (_, __, ___) => const Text('آ'),
      ),
      dark: true,
      rtl: true,
    ));
    final size = tester.getSize(find.byType(AFBaseButton));
    expect(size.width, greaterThanOrEqualTo(44));
    expect(size.height, greaterThanOrEqualTo(44));
  });

  testWidgets('base button releases pressed state on cancellation', (tester) async {
    var count = 0;
    await tester.pumpWidget(host(AFBaseButton(
      onTap: () => count++,
      padding: const EdgeInsets.all(8),
      borderRadius: 4,
      backgroundColor: (_, __, ___) => Colors.white,
      builder: (_, __, ___) => const Text('Press'),
    )));
    final gesture = await tester.startGesture(tester.getCenter(find.text('Press')));
    await tester.pump(const Duration(milliseconds: 150));
    await gesture.cancel();
    await tester.pump();
    expect(count, 0);
    await tester.tap(find.text('Press'));
    expect(count, 1);
  });

  testWidgets('dropdown opens by keyboard and navigates to the next option',
      (tester) async {
    _Choice? selected;
    final controller = AFPopoverController();
    await tester.pumpWidget(host(
      SizedBox(
        width: 240,
        child: AFDropDownMenu<_Choice>(
          items: _Choice.values,
          selectedItems: const [],
          emptyLabel: 'Pick',
          controller: controller,
          onSelected: (value) => selected = value,
        ),
      ),
      dark: true,
      rtl: true,
    ));
    await tester.sendKeyEvent(LogicalKeyboardKey.tab);
    await tester.pump();
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pumpAndSettle();
    expect(controller.isOpen, isTrue);
    expect(find.text('First'), findsOneWidget);
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowDown);
    await tester.pump();
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pumpAndSettle();
    expect(selected, _Choice.second);
    expect(controller.isOpen, isFalse);
    await tester.pumpWidget(host(const SizedBox()));
    controller.dispose();
  });

  testWidgets('dropdown uses finite width and opens above the bottom edge',
      (tester) async {
    final controller = AFPopoverController();
    await tester.pumpWidget(host(
      Align(
        alignment: Alignment.bottomRight,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            AFDropDownMenu<_Choice>(
              items: _Choice.values,
              selectedItems: const [],
              emptyLabel: 'Pick',
              controller: controller,
              onSelected: (_) {},
            ),
          ],
        ),
      ),
      rtl: true,
    ));
    final trigger = tester.getRect(find.byType(AFBaseButton));
    expect(trigger.width, 240);
    await tester.tap(find.text('Pick'));
    await tester.pumpAndSettle();
    final option = tester.getRect(find.text('Third'));
    expect(option.bottom, lessThan(trigger.top));
    expect(option.left, greaterThanOrEqualTo(0));
    expect(option.right, lessThanOrEqualTo(800));
    expect(tester.takeException(), isNull);
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pumpAndSettle();
    expect(controller.isOpen, isFalse);
    await tester.pumpWidget(host(const SizedBox()));
    controller.dispose();
  });

  testWidgets('disabled dropdown rejects controller-driven opening',
      (tester) async {
    final controller = AFPopoverController(isOpen: true);
    await tester.pumpWidget(host(SizedBox(
      width: 240,
      child: AFDropDownMenu<_Choice>(
        items: _Choice.values,
        selectedItems: const [],
        controller: controller,
        isDisabled: true,
        onSelected: (_) => fail('disabled dropdown selected an item'),
      ),
    )));
    await tester.pumpAndSettle();
    expect(controller.isOpen, isFalse);
    expect(find.text('First'), findsNothing);
    await tester.pumpWidget(host(const SizedBox()));
    controller.dispose();
  });

}
