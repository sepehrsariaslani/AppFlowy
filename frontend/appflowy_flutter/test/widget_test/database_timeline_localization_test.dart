import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'test_asset_bundle.dart';

void main() {
  setUpAll(EasyLocalization.ensureInitialized);

  testWidgets('Timeline controls use English text and left-to-right layout', (
    tester,
  ) async {
    await _pumpTimelineLabels(tester, const Locale('en', 'US'));

    expect(find.text('Manage in Calendar'), findsOneWidget);
    expect(find.text('Could not read dates for 3 rows.'), findsOneWidget);
    expect(
      Directionality.of(tester.element(find.text('Manage in Calendar'))),
      TextDirection.ltr,
    );
  });

  testWidgets('Timeline controls use Persian text and right-to-left layout', (
    tester,
  ) async {
    await _pumpTimelineLabels(tester, const Locale('fa'));

    expect(find.text('مدیریت در تقویم'), findsOneWidget);
    expect(find.text('خواندن تاریخ ۳ ردیف ناموفق بود.'), findsOneWidget);
    expect(
      Directionality.of(tester.element(find.text('مدیریت در تقویم'))),
      TextDirection.rtl,
    );
  });
}

Future<void> _pumpTimelineLabels(WidgetTester tester, Locale locale) async {
  await tester.pumpWidget(
    EasyLocalization(
      supportedLocales: const [Locale('en', 'US'), Locale('fa')],
      startLocale: locale,
      path: 'assets/translations',
      fallbackLocale: const Locale('en', 'US'),
      useFallbackTranslations: true,
      saveLocale: false,
      assetLoader: const TestBundleAssetLoader(),
      child: Builder(
        builder: (context) => MaterialApp(
          locale: context.locale,
          supportedLocales: context.supportedLocales,
          localizationsDelegates: context.localizationDelegates,
          home: Scaffold(
            body: Column(
              children: [
                Text('databaseTimeline.manageInCalendar'.tr()),
                Text(
                  'databaseTimeline.dateReadFailed'.tr(
                    namedArgs: {'count': locale.languageCode == 'fa' ? '۳' : '3'},
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}
