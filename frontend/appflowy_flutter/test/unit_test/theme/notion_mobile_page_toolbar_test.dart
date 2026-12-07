import 'package:appflowy/plugins/document/presentation/editor_plugins/mobile_toolbar_v3/appflowy_mobile_toolbar.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/page_style/_page_style_layout.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('toolbar pilot targets controls rather than spacer entries', () {
    expect(mobileToolbarScrollIndex(0), 1);
    expect(mobileToolbarScrollIndex(1), 3);
    expect(mobileToolbarScrollIndex(5), 11);
  });

  testWidgets('page style groups adapt to narrow width and large text',
      (tester) async {
    const first = ValueKey('first');
    const second = ValueKey('second');

    Future<void> pump(double width, double scale, TextDirection direction) =>
        tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: Center(
                child: SizedBox(
                  width: width,
                  child: Builder(
                    builder: (context) => MediaQuery(
                      data: MediaQuery.of(context).copyWith(
                        textScaler: TextScaler.linear(scale),
                      ),
                      child: Directionality(
                        textDirection: direction,
                        child: const PageStyleOptionGroups(
                          first: SizedBox(key: first, height: 52),
                          second: SizedBox(key: second, height: 52),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        );

    await pump(280, 1, TextDirection.rtl);
    expect(tester.getTopLeft(find.byKey(second)).dy,
        greaterThan(tester.getBottomLeft(find.byKey(first)).dy),);
    expect(tester.getSize(find.byKey(first)).width, 280);

    await pump(400, 1, TextDirection.rtl);
    expect(tester.getTopLeft(find.byKey(first)).dy,
        tester.getTopLeft(find.byKey(second)).dy,);
    expect(tester.getTopLeft(find.byKey(first)).dx,
        greaterThan(tester.getTopLeft(find.byKey(second)).dx),);

    await pump(400, 1, TextDirection.ltr);
    expect(tester.getTopLeft(find.byKey(first)).dx,
        lessThan(tester.getTopLeft(find.byKey(second)).dx),);

    await pump(400, 2, TextDirection.rtl);
    expect(tester.getTopLeft(find.byKey(second)).dy,
        greaterThan(tester.getBottomLeft(find.byKey(first)).dy),);
    expect(tester.takeException(), isNull);
  });
}
