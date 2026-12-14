import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:appflowy_ui/src/component/popover/shadcn/_portal.dart';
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

class _LongChoice with AFDropDownMenuMixin {
  const _LongChoice(this.label);
  @override
  final String label;
}

void main() {
  test('custom surfaces preserve readable status colors', () {
    for (final surface in [Colors.white, Colors.black, const Color(0xff9d743f)]) {
      final material = ThemeData(colorScheme: ColorScheme.fromSeed(
        seedColor: Colors.deepPurple,
      ).copyWith(surface: surface),);
      final adapted = adaptMaterialTheme(AppFlowyDefaultTheme().light(), material);
      for (final text in [
        adapted.textColorScheme.info,
        adapted.textColorScheme.success,
        adapted.textColorScheme.warning,
        adapted.textColorScheme.error,
        adapted.textColorScheme.featured,
      ]) {
        expect(semanticContrastRatio(surface, surface, text), greaterThanOrEqualTo(4.5));
      }
    }
  });

  testWidgets('filled text and destructive labels use their own contrast', (tester) async {
    final surface = Colors.white;
    final adapted = adaptMaterialTheme(AppFlowyDefaultTheme().light(),
      ThemeData(colorScheme: ColorScheme.fromSeed(seedColor: Colors.yellow)
        .copyWith(surface: surface, primary: Colors.yellow, onPrimary: Colors.white),),);
    await tester.pumpWidget(MaterialApp(
      home: AppFlowyTheme(data: adapted,
        child: Scaffold(body: Column(children: [
          AFFilledTextButton.primary(text: 'Save', onTap: () {}),
          AFFilledTextButton.destructive(text: 'Delete', onTap: () {}),
        ],),),
      ),
    ),);
    final save = tester.widget<Text>(find.text('Save')).style!.color!;
    final delete = tester.widget<Text>(find.text('Delete')).style!.color!;
    expect(semanticContrastRatio(adapted.fillColorScheme.themeThick, surface, save), greaterThanOrEqualTo(4.5));
    expect(semanticContrastRatio(adapted.fillColorScheme.errorThick, surface, delete), greaterThanOrEqualTo(4.5));
  });

  testWidgets('disabled filled icon text is not an actionable focus target', (tester) async {
    await tester.pumpWidget(MaterialApp(home: AppFlowyTheme(
      data: AppFlowyDefaultTheme().light(),
      child: Scaffold(body: Center(child: SizedBox(width: 180,
        child: AFFilledIconTextButton.disabled(text: 'غیرفعال',
          iconBuilder: (_, __, ___) => const Icon(Icons.save),),
      ),),),
    ),),);
    final button = tester.widget<AFBaseButton>(find.byType(AFBaseButton));
    expect(button.disabled, isTrue);
    await tester.sendKeyEvent(LogicalKeyboardKey.tab);
    await tester.tap(find.text('غیرفعال'));
    expect(tester.takeException(), isNull);
  });


  testWidgets('action menu keyboard skips disabled items and reveals End', (tester) async {
    var selected = -1;
    await tester.pumpWidget(MaterialApp(
      home: AppFlowyTheme(data: AppFlowyDefaultTheme().dark(),
        child: Scaffold(body: Center(child: AFMenu(
          width: 240, maxHeight: 160, keyboardNavigation: true,
          children: List.generate(12, (i) => AFTextMenuItem(
            title: 'Action $i', onTap: i == 1 ? null : () => selected = i,
          ),),
        ),),),
      ),
    ),);
    await tester.pumpAndSettle();
    await tester.sendKeyEvent(LogicalKeyboardKey.home);
    await tester.pumpAndSettle();
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowDown);
    await tester.pumpAndSettle();
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    expect(selected, 2);
    await tester.sendKeyEvent(LogicalKeyboardKey.end);
    await tester.pumpAndSettle();
    expect(find.text('Action 11').hitTestable(), findsOneWidget);
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    expect(selected, 11);
  });


  testWidgets('mobile sheet header keeps RTL title and actions separate at scale two', (tester) async {
    var closed = 0;
    var saved = 0;
    await tester.pumpWidget(MaterialApp(
      home: AppFlowyTheme(
        data: AppFlowyDefaultTheme().dark(fontFamily: 'Peyda'),
        child: MediaQuery(
          data: const MediaQueryData(textScaler: TextScaler.linear(2)),
          child: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(body: Center(child: SizedBox(
              width: 280,
              child: AFMobileSheetHeader(
                title: const Text('تنظیمات پیشرفته و عنوان طولانی'),
                leading: [TextButton(onPressed: () => closed++, child: const Text('بستن'))],
                trailing: [TextButton(onPressed: () => saved++, child: const Text('ذخیره'))],
              ),
            ),),),
          ),
        ),
      ),
    ),);
    final title = tester.getRect(find.text('تنظیمات پیشرفته و عنوان طولانی'));
    final close = tester.getRect(find.text('بستن'));
    final save = tester.getRect(find.text('ذخیره'));
    expect(close.top, greaterThanOrEqualTo(title.bottom));
    expect(save.top, greaterThanOrEqualTo(title.bottom));
    expect(close.overlaps(save), isFalse);
    expect(close.left, greaterThan(save.left));
    await tester.tap(find.text('بستن'));
    await tester.tap(find.text('ذخیره'));
    expect(closed, 1);
    expect(saved, 1);
    expect(tester.takeException(), isNull);
  });


  test('custom Material palette reaches modern surface and accent tokens', () {
    for (final dark in [false, true]) {
      final base = dark ? AppFlowyDefaultTheme().dark(fontFamily: 'Peyda')
          : AppFlowyDefaultTheme().light(fontFamily: 'Peyda');
      final surface = dark ? const Color(0xff242035) : const Color(0xfff8efff);
      final accent = dark ? const Color(0xffe6ceff) : const Color(0xff542080);
      final material = ThemeData(colorScheme: ColorScheme.fromSeed(
        seedColor: accent, brightness: dark ? Brightness.dark : Brightness.light,
      ).copyWith(surface: surface, primary: accent, onSurface: surface, onPrimary: accent),);
      final adapted = adaptMaterialTheme(base, material);
      expect(adapted.backgroundColorScheme.primary, surface);
      expect(adapted.fillColorScheme.themeThick, accent);
      expect(adapted.textColorScheme.primary, isNot(surface));
      expect(adapted.textColorScheme.onFill, isNot(accent));
      expect(adapted.textStyle, same(base.textStyle));
      expect(adapted.spacing, same(base.spacing));
      expect(adapted.fillColorScheme.errorThick, base.fillColorScheme.errorThick);
    }
  });

  testWidgets('AFTextField preserves external value and distinguishes disabled and read-only',
      (tester) async {
    final controller = TextEditingController(text: 'متن');
    Widget field({bool enabled = true, bool readOnly = false}) => MaterialApp(
      home: AppFlowyTheme(
        data: AppFlowyDefaultTheme().light(fontFamily: 'Peyda'),
        child: Scaffold(body: AFTextField(
          controller: controller, initialText: 'other', enabled: enabled, readOnly: readOnly,
        ),),
      ),
    );
    await tester.pumpWidget(field(enabled: false));
    expect(controller.text, 'متن');
    expect(tester.widget<TextField>(find.byType(TextField)).enabled, false);
    await tester.pumpWidget(field(readOnly: true));
    expect(tester.widget<TextField>(find.byType(TextField)).readOnly, true);
    expect(tester.widget<TextField>(find.byType(TextField)).enabled, true);
    await tester.pumpWidget(const SizedBox());
    controller.dispose();
  });

  testWidgets('AFTextField skips composing and selection-only validation', (tester) async {
    final controller = TextEditingController();
    var validations = 0;
    await tester.pumpWidget(MaterialApp(
      home: AppFlowyTheme(data: AppFlowyDefaultTheme().light(),
        child: Scaffold(body: AFTextField(controller: controller, validator: (_) {
          validations++;
          return (false, '');
        },),),
      ),
    ),);
    controller.value = const TextEditingValue(text: 'آ', selection: TextSelection.collapsed(offset: 1), composing: TextRange(start: 0, end: 1));
    await tester.pump();
    expect(validations, 0);
    controller.clearComposing();
    await tester.pump();
    expect(validations, 1);
    controller.selection = const TextSelection.collapsed(offset: 0);
    await tester.pump();
    expect(validations, 1);
    await tester.pumpWidget(const SizedBox());
    controller.dispose();
  });


  test('tag contrast preserves readable tokens and corrects low contrast',
      () {
    expect(readableTagForeground(Colors.black, Colors.white, Colors.white),
        Colors.white,);
    expect(readableTagForeground(Colors.white, Colors.black, Colors.white),
        Colors.black,);
    for (final surface in [Colors.white, Colors.black]) {
      for (final fill in [Colors.yellow, Colors.deepPurple, const Color(0x4055aaff)]) {
        final background = Color.alphaBlend(fill, surface);
        final foreground = readableTagForeground(fill, surface, Colors.grey);
        final a = Color.alphaBlend(foreground, background).computeLuminance();
        final b = background.computeLuminance();
        expect((a > b ? (a + .05) / (b + .05) : (b + .05) / (a + .05)),
            greaterThanOrEqualTo(4.5),);
      }
    }
  });

  test('guest warning badge text is readable with both built-in themes', () {
    for (final theme in [
      AppFlowyDefaultTheme().light(),
      AppFlowyDefaultTheme().dark(),
    ]) {
      final fill = theme.fillColorScheme.warningLight;
      final surface = theme.surfaceColorScheme.primary;
      final background = Color.alphaBlend(fill, surface);
      final foreground = readableTagForeground(fill, surface, theme.textColorScheme.warning);
      final a = Color.alphaBlend(foreground, background).computeLuminance();
      final b = background.computeLuminance();
      expect((a > b ? (a + .05) / (b + .05) : (b + .05) / (a + .05)),
          greaterThanOrEqualTo(4.5),);
    }
  });


  test('gap-anchored popover fits one side when both sides are short', () {
    final delegate = ShadPositionDelegate(
      target: const Offset(400, 300),
      verticalOffset: 32,
      preferBelow: true,
      constrainToAvailableSide: true,
    );
    const viewport = Size(800, 600);
    final constraints =
        delegate.getConstraintsForChild(BoxConstraints.tight(viewport));
    expect(constraints.maxHeight, 268);
    final size = constraints.constrain(const Size(240, 300));
    final offset = delegate.getPositionForChild(viewport, size);
    expect(offset.dy, greaterThanOrEqualTo(0));
    expect(offset.dy + size.height, lessThanOrEqualTo(viewport.height));
  });


  Widget host(Widget child, {bool dark = false, bool rtl = false, double scale = 1}) => MaterialApp(
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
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

  testWidgets('base button shows and clears keyboard pressed feedback',
      (tester) async {
    final focus = FocusNode();
    final otherFocus = FocusNode();
    var count = 0;
    await tester.pumpWidget(host(
      Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          AFBaseButton(
            focusNode: focus,
            autofocus: true,
            onTap: () => count++,
            padding: const EdgeInsets.all(8),
            borderRadius: 4,
            backgroundColor: (_, __, ___) => Colors.white,
            builder: (_, __, ___) => const Text('آ'),
          ),
          Focus(focusNode: otherFocus, child: const Text('Other')),
        ],
      ),
      dark: true,
      rtl: true,
      scale: 2,
    ),);
    await tester.pumpAndSettle();
    Color? background() => tester
        .widgetList<DecoratedBox>(
          find.descendant(
            of: find.byType(AFBaseButton),
            matching: find.byType(DecoratedBox),
          ),
        )
        .map((box) => (box.decoration as BoxDecoration).color)
        .firstWhere((color) => color != null);

    expect(focus.hasPrimaryFocus, isTrue);
    expect(background(), Colors.white);
    await tester.sendKeyDownEvent(LogicalKeyboardKey.space);
    await tester.pump();
    expect(count, 1);
    expect(background(), isNot(Colors.white));
    await tester.sendKeyUpEvent(LogicalKeyboardKey.space);
    await tester.pump();
    expect(background(), Colors.white);

    await tester.sendKeyDownEvent(LogicalKeyboardKey.enter);
    await tester.pump();
    otherFocus.requestFocus();
    await tester.pumpAndSettle();
    expect(otherFocus.hasPrimaryFocus, isTrue);
    expect(focus.hasPrimaryFocus, isFalse);
    expect(background(), Colors.white);
    await tester.sendKeyUpEvent(LogicalKeyboardKey.enter);
    expect(count, 2);
    await tester.pumpWidget(host(const SizedBox()));
    focus.dispose();
    otherFocus.dispose();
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
    ),);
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
    ),),);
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
    ),);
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
    ),);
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
    ),),);
    await tester.pumpAndSettle();
    expect(controller.isOpen, isFalse);
    expect(find.text('First'), findsNothing);
    await tester.pumpWidget(host(const SizedBox()));
    controller.dispose();
  });

  testWidgets('long dropdown scrolls to End and Home at large RTL text scale',
      (tester) async {
    final controller = AFPopoverController();
    final items = List.generate(100, (i) => _LongChoice('گزینه $i'));
    _LongChoice? selected;
    await tester.pumpWidget(host(
      SizedBox(
        width: 240,
        child: AFDropDownMenu<_LongChoice>(
          items: items,
          selectedItems: const [],
          emptyLabel: 'انتخاب',
          controller: controller,
          onSelected: (value) => selected = value,
        ),
      ),
      dark: true,
      rtl: true,
      scale: 2,
    ),);
    await tester.tap(find.text('انتخاب'));
    await tester.pumpAndSettle();
    await tester.sendKeyEvent(LogicalKeyboardKey.end);
    await tester.pumpAndSettle();
    final list = find.byType(ListView);
    final viewport = tester.getRect(list);
    expect(viewport.top, greaterThanOrEqualTo(0));
    expect(viewport.bottom, lessThanOrEqualTo(600));
    expect(find.text('گزینه 99').hitTestable(), findsOneWidget);
    await tester.sendKeyEvent(LogicalKeyboardKey.home);
    await tester.pumpAndSettle();
    expect(find.text('گزینه 0').hitTestable(), findsOneWidget);
    await tester.sendKeyEvent(LogicalKeyboardKey.end);
    await tester.pumpAndSettle();
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pumpAndSettle();
    expect(selected, same(items.last));
    expect(controller.isOpen, isFalse);
    // Selection restores focus to the trigger: Enter opens it again.
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pumpAndSettle();
    expect(controller.isOpen, isTrue);
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pumpAndSettle();
    expect(controller.isOpen, isFalse);
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pumpAndSettle();
    expect(controller.isOpen, isTrue);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(host(const SizedBox()));
    controller.dispose();
  });

  testWidgets('dropdown reveals an initially selected offscreen item',
      (tester) async {
    final controller = AFPopoverController();
    final items = List.generate(100, (i) => _LongChoice('گزینه $i'));
    _LongChoice? selected;
    await tester.pumpWidget(host(
      SizedBox(
        width: 240,
        child: AFDropDownMenu<_LongChoice>(
          items: items,
          selectedItems: [items[80]],
          controller: controller,
          onSelected: (value) => selected = value,
        ),
      ),
      rtl: true,
      scale: 2,
    ),);
    await tester.tap(find.text('گزینه 80'));
    await tester.pumpAndSettle();
    final option = find.text('گزینه 80').hitTestable();
    expect(option, findsNWidgets(2)); // trigger and visible option
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowDown);
    await tester.pumpAndSettle();
    expect(find.text('گزینه 81').hitTestable(), findsOneWidget);
    await tester.tap(find.text('گزینه 81'));
    await tester.pumpAndSettle();
    expect(selected, same(items[81]));
    expect(controller.isOpen, isFalse);
    await tester.pumpWidget(host(const SizedBox()));
    controller.dispose();
  });

  testWidgets('base button does not dispose a caller-owned focus node',
      (tester) async {
    final first = FocusNode();
    final second = FocusNode();
    Widget button(FocusNode node) => AFBaseButton(
      focusNode: node,
      onTap: () {},
      padding: EdgeInsets.zero,
      borderRadius: 4,
      builder: (_, __, ___) => const Text('Go'),
    );
    await tester.pumpWidget(host(button(first)));
    first.requestFocus();
    await tester.pump();
    expect(first.hasPrimaryFocus, isTrue);
    await tester.pumpWidget(host(button(second)));
    second.requestFocus();
    await tester.pump();
    expect(second.hasPrimaryFocus, isTrue);
    await tester.pumpWidget(host(const SizedBox()));
    first.addListener(() {});
    second.addListener(() {});
    first.dispose();
    second.dispose();
  });

  testWidgets('empty dropdown ignores navigation and can be dismissed',
      (tester) async {
    final controller = AFPopoverController();
    await tester.pumpWidget(host(SizedBox(
      width: 200,
      child: AFDropDownMenu<_Choice>(
        items: const [],
        selectedItems: const [],
        emptyLabel: 'Empty',
        controller: controller,
        onSelected: (_) => fail('empty menu must not select'),
      ),
    ),),);
    await tester.tap(find.text('Empty'));
    await tester.pumpAndSettle();
    await tester.sendKeyEvent(LogicalKeyboardKey.end);
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pumpAndSettle();
    expect(controller.isOpen, isFalse);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(host(const SizedBox()));
    controller.dispose();
  });

  testWidgets('long shared menu scrolls within viewport and exposes last item',
      (tester) async {
    var count = 0;
    await tester.pumpWidget(host(
      AFMenu(
        width: 240,
        maxHeight: 180,
        children: [
          AFMenuSection(
            title: 'گزینه‌ها',
            children: List.generate(20, (index) => AFTextMenuItem(
              title: 'گزینه $index',
              onTap: () => count++,
            ),),
          ),
        ],
      ),
      rtl: true,
      scale: 2,
    ),);
    expect(tester.getSize(find.byType(AFMenu)).height, lessThanOrEqualTo(180));
    await tester.ensureVisible(find.text('گزینه 19'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('گزینه 19'));
    expect(count, 1);
    expect(tester.takeException(), isNull);
  });

  testWidgets('disabled text menu item does not handle pointer or keyboard',
      (tester) async {
    await tester.pumpWidget(host(SizedBox(
      width: 240,
      child: AFMenu(children: const [
        AFTextMenuItem(title: 'Disabled', onTap: null),
      ],),
    ),),);
    final button = tester.widget<AFBaseButton>(find.byType(AFBaseButton));
    expect(button.disabled, isTrue);
    expect(button.onTap, isNull);
    await tester.tap(find.text('Disabled'));
    await tester.sendKeyEvent(LogicalKeyboardKey.tab);
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    expect(tester.takeException(), isNull);
  });

  testWidgets('modal header and footer wrap in narrow RTL at scale two',
      (tester) async {
    Widget action(String label) => SizedBox(
      width: 120,
      child: TextButton(onPressed: () {}, child: Text(label)),
    );
    await tester.pumpWidget(host(
      SizedBox(
        width: 280,
        child: AFModal(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              AFModalHeader(
                leading: const Text('تنظیمات'),
                trailing: [action('بستن'), action('راهنما')],
              ),
              const AFModalBody(child: Text('متن')),
              AFModalFooter(
                leading: [action('حذف')],
                trailing: [action('لغو'), action('ذخیره')],
              ),
            ],
          ),
        ),
      ),
      dark: true,
      rtl: true,
      scale: 2,
    ),);
    expect(find.text('ذخیره'), findsOneWidget);
    expect(tester.getRect(find.text('ذخیره')).top,
        greaterThan(tester.getRect(find.text('حذف')).top),);
    expect(tester.takeException(), isNull);
  });

}
