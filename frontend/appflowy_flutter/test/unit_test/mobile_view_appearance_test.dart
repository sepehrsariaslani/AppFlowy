import 'package:appflowy/plugins/database/tab_bar/desktop/desktop_tab_appearance.dart';
import 'package:appflowy/plugins/database/tab_bar/mobile/mobile_view_appearance.dart';
import 'package:appflowy/plugins/database/tab_bar/mobile/mobile_view_appearance_menu.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('uses the default on invalid preferences and keeps account scopes separate', () {
    expect(MobileViewAppearance.read('broken'), MobileViewAppearance.both);
    expect(MobileViewAppearance.read('icon').showsName, isFalse);
    expect(MobileViewAppearance.read('name').showsIcon, isFalse);
    expect(MobileViewAppearance.both.showsName, isTrue);
    expect(MobileViewAppearance.both.showsIcon, isTrue);

    final a = mobileViewAppearanceKey(account: '5', workspace: 'ops', database: 'board');
    final b = mobileViewAppearanceKey(account: '8', workspace: 'ops', database: 'board');
    final c = mobileViewAppearanceKey(account: '5', workspace: 'sales', database: 'board');
    expect(a, isNotNull);
    expect(a, isNot(b));
    expect(a, isNot(c));
    expect(mobileViewAppearanceKey(account: '0', workspace: 'ops', database: 'board'), isNull);
  });

  testWidgets('RTL appearance picker exposes all three choices and calls selection', (tester) async {
    MobileViewAppearance? selected;
    await tester.pumpWidget(
      MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(
            body: MobileViewAppearanceMenu(
              mode: MobileViewAppearance.both,
              title: 'ظاهر انتخابگر نما',
              hint: 'فقط روی همین دستگاه',
              labels: const {
                MobileViewAppearance.both: 'نام و آیکن',
                MobileViewAppearance.iconOnly: 'فقط آیکن',
                MobileViewAppearance.nameOnly: 'فقط نام',
              },
              onSelected: (value) => selected = value,
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.byKey(const ValueKey('mobile-database-view-appearance-menu')));
    await tester.pumpAndSettle();
    expect(find.text('نام و آیکن'), findsOneWidget);
    expect(find.text('فقط نام'), findsOneWidget);
    expect(find.text('فقط آیکن'), findsOneWidget);
    await tester.tap(find.text('فقط آیکن'));
    await tester.pumpAndSettle();
    expect(selected, MobileViewAppearance.iconOnly);
  });

  testWidgets('desktop tab remembers its own choice and rejects a stale chooser',
      (tester) async {
    final stored = <String, String>{};
    ValueChanged<MobileViewAppearance>? choose;
    String key(String account, String view) => desktopTabAppearanceKey(
          account: account,
          workspace: 'ops',
          database: 'projects',
          view: view,
        )!;

    Widget harness(String? scope) => MaterialApp(
          home: Scaffold(
            body: DesktopTabAppearance(
              storageKey: scope,
              read: (key) async => stored[key],
              write: (key, mode) async {
                stored[key] = mode.storageValue;
              },
              builder: (mode, onSelected) {
                choose = onSelected;
                return Row(
                  children: [
                    if (mode.showsName) const Text('کارهای من'),
                    if (mode.showsIcon) const Icon(Icons.table_rows),
                  ],
                );
              },
            ),
          ),
        );

    final first = key('5', 'task');
    await tester.pumpWidget(harness(first));
    await tester.pumpAndSettle();
    choose!(MobileViewAppearance.iconOnly);
    await tester.pumpAndSettle();
    expect(find.text('کارهای من'), findsNothing);
    expect(find.byIcon(Icons.table_rows), findsOneWidget);
    expect(stored[first], 'icon');
    final stale = choose!;

    await tester.pumpWidget(harness(key('5', 'sprint')));
    await tester.pumpAndSettle();
    expect(find.text('کارهای من'), findsOneWidget);
    await tester.pumpWidget(harness(key('8', 'task')));
    await tester.pumpAndSettle();
    stale(MobileViewAppearance.nameOnly);
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.table_rows), findsOneWidget);
    expect(stored, {first: 'icon'});

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpWidget(harness(first));
    await tester.pumpAndSettle();
    expect(find.text('کارهای من'), findsNothing);

    await tester.pumpWidget(harness(null));
    await tester.pumpAndSettle();
    expect(find.text('کارهای من'), findsOneWidget);
    expect(choose, isNull);
  });


  testWidgets('desktop keyboard opens only the scoped focused tab menu',
      (tester) async {
    final first = FocusNode();
    final second = FocusNode();
    final opened = <String>[];
    int activated = 0;

    Widget tab(String name, FocusNode node, VoidCallback? open) {
      return DesktopTabMenuShortcuts(
        onOpenMenu: open,
        child: TextButton(
          focusNode: node,
          onPressed: () => activated++,
          child: Text(name),
        ),
      );
    }

    await tester.pumpWidget(
      MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(
            body: Column(
              children: [
                tab('کارهای من', first, () => opened.add('task')),
                tab('نمای تعبیه‌شده', second, null),
              ],
            ),
          ),
        ),
      ),
    );
    first.requestFocus();
    await tester.pumpAndSettle();
    await tester.sendKeyEvent(LogicalKeyboardKey.f10);
    expect(opened, isEmpty);
    await tester.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
    await tester.sendKeyEvent(LogicalKeyboardKey.f10);
    await tester.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
    await tester.sendKeyEvent(LogicalKeyboardKey.contextMenu);
    expect(opened, ['task', 'task']);

    second.requestFocus();
    await tester.pumpAndSettle();
    await tester.sendKeyEvent(LogicalKeyboardKey.contextMenu);
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    expect(opened, ['task', 'task']);
    expect(activated, 1);

    await tester.pumpWidget(const SizedBox.shrink());
    first.dispose();
    second.dispose();
  });

}
