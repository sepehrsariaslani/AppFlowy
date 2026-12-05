import 'package:appflowy/plugins/database/tab_bar/mobile/mobile_view_appearance.dart';
import 'package:appflowy/plugins/database/tab_bar/mobile/mobile_view_appearance_menu.dart';
import 'package:flutter/material.dart';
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
}
