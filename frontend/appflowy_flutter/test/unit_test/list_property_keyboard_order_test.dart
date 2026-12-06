import 'package:appflowy/plugins/database/grid/presentation/list_property_keyboard_order.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('uses the actual neighboring field and rejects title, missing and duplicate IDs', () {
    const fields = [
      (id: 'title', primary: true),
      (id: 'owner', primary: false),
      (id: 'due', primary: false),
      (id: 'status', primary: false),
    ];

    expect(adjacentListProperty(fields, 'due', -1), 'owner');
    expect(adjacentListProperty(fields, 'due', 1), 'status');
    expect(adjacentListProperty(fields, 'title', 1), isNull);
    expect(adjacentListProperty(fields, 'owner', -1), isNull);
    expect(adjacentListProperty(fields, 'missing', 1), isNull);
    expect(adjacentListProperty([...fields, fields[2]], 'due', 1), isNull);
  });

  test('matches Persian property name variants without changing word boundaries', () {
    const name = 'پیگیری‌کیفیت ۱۲';
    expect(listPropertySearchKey(name), listPropertySearchKey('  پيگيري كيفيت 12 '));
    expect(listPropertySearchKey(name).contains(listPropertySearchKey('كيفيت ١٢')), isTrue);
    expect(listPropertySearchKey(name).contains('پیگیریکیفیت 12'), isFalse);
    expect(listPropertySearchKey('Owner  12'), 'owner  12');
    expect(name, 'پیگیری‌کیفیت ۱۲');
  });

  testWidgets('Alt arrows act only on the focused property and preserve ordinary activation', (tester) async {
    final focus = FocusNode();
    final movements = <int>[];
    var checked = false;
    addTearDown(focus.dispose);

    Widget fixture({required bool canMove}) => MaterialApp(
          home: Scaffold(
            body: Directionality(
              textDirection: TextDirection.rtl,
              child: ListPropertyKeyboardOrder(
                onMove: canMove ? movements.add : null,
                child: Checkbox(
                  focusNode: focus,
                  value: checked,
                  onChanged: (next) { checked = next ?? false; },
                ),
              ),
            ),
          ),
        );

    await tester.pumpWidget(fixture(canMove: true));
    focus.requestFocus();
    await tester.pump();
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowUp);
    expect(movements, isEmpty);

    await tester.sendKeyDownEvent(LogicalKeyboardKey.altLeft);
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowUp);
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowDown);
    await tester.sendKeyUpEvent(LogicalKeyboardKey.altLeft);

    expect(movements, [-1, 1]);
    expect(checked, isFalse);
    expect(focus.hasFocus, isTrue);
    await tester.sendKeyEvent(LogicalKeyboardKey.space);
    expect(checked, isTrue);

    await tester.pumpWidget(fixture(canMove: false));
    focus.requestFocus();
    await tester.pump();
    await tester.sendKeyDownEvent(LogicalKeyboardKey.altLeft);
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowDown);
    await tester.sendKeyUpEvent(LogicalKeyboardKey.altLeft);
    expect(movements, [-1, 1]);
  });
}
