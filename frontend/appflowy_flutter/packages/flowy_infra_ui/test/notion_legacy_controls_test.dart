import 'package:flowy_infra_ui/style_widget/button.dart';
import 'package:flowy_infra_ui/style_widget/icon_button.dart';
import 'package:flowy_infra_ui/widget/flowy_tooltip.dart';
import 'package:flowy_infra_ui/style_widget/text_field.dart';
import 'package:flowy_infra_ui/style_widget/text_input.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  Widget host(Widget child) => MaterialApp(
    theme: ThemeData(platform: TargetPlatform.macOS),
    home: Directionality(textDirection: TextDirection.rtl,
      child: Scaffold(body: Center(child: SizedBox(width: 240, child: child)))),
  );

  testWidgets('legacy button supports keyboard and disabled action is blocked', (tester) async {
    var count = 0;
    Widget control(bool disabled) => FlowyButton(
      text: const Text('انتخاب'), onTap: () => count++, disable: disabled,
    );
    await tester.pumpWidget(host(control(false)));
    await tester.sendKeyEvent(LogicalKeyboardKey.tab);
    await tester.pump();
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    expect(count, 1);
    await tester.sendKeyEvent(LogicalKeyboardKey.space);
    expect(count, 2);
    await tester.pumpWidget(host(control(true)));
    await tester.tap(find.text('انتخاب'));
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    expect(count, 2);
  });

  testWidgets('legacy field swaps controllers and focus nodes without owning external objects', (tester) async {
    final a = TextEditingController(text: 'اول');
    final b = TextEditingController(text: 'دوم');
    final nodeA = FocusNode();
    final nodeB = FocusNode();
    await tester.pumpWidget(host(FlowyTextField(controller: a, focusNode: nodeA, autoFocus: false)));
    await tester.pumpWidget(host(FlowyTextField(controller: b, focusNode: nodeB, autoFocus: false)));
    expect(find.text('دوم'), findsOneWidget);
    a.text = 'still alive';
    await tester.pumpWidget(host(const FlowyTextField(autoFocus: false)));
    expect(find.text('دوم'), findsOneWidget);
    await tester.pumpWidget(host(const SizedBox()));
    b.text = 'still alive';
    a.dispose(); b.dispose(); nodeA.dispose(); nodeB.dispose();
  });

  testWidgets('legacy search defaults to logical start and keeps swapped external controllers', (tester) async {
    final a = TextEditingController(text: 'اول');
    final b = TextEditingController(text: 'دوم');
    await tester.pumpWidget(host(StyledSearchTextInput(controller: a)));
    await tester.pumpWidget(host(StyledSearchTextInput(controller: b)));
    expect(find.text('دوم'), findsOneWidget);
    expect(tester.widget<TextFormField>(find.byType(TextFormField)).controller, b);
    expect(tester.widget<TextField>(find.byType(TextField)).textAlign, TextAlign.start);
    await tester.pumpWidget(host(const SizedBox()));
    a.dispose(); b.dispose();
  });
  testWidgets('empty tooltip renders no tooltip overlay', (tester) async {
    await tester.pumpWidget(host(const FlowyTooltip(message: '', child: Text('Anchor'))));
    expect(find.byType(Tooltip), findsNothing);
    expect(find.text('Anchor'), findsOneWidget);
  });

  testWidgets('standalone mobile icon requests 44 logical pixels', (tester) async {
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData(platform: TargetPlatform.iOS),
      home: Scaffold(body: Center(child: FlowyIconButton(
        width: 20,
        ensureMinimumTouchTarget: true,
        onPressed: () {},
        icon: const Icon(Icons.more_horiz, size: 16),
      ))),
    ));
    final size = tester.getSize(find.byType(FlowyIconButton));
    expect(size, const Size(44, 44));
  });

}
