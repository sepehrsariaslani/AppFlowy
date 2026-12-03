import 'package:appflowy/workspace/presentation/home/menu/sidebar/footer/sidebar_upgrade_application_button.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'test_asset_bundle.dart';

void main() {
  setUpAll(() async {
    SharedPreferences.setMockInitialValues({});
    EasyLocalization.logger.enableLevels = [];
    await EasyLocalization.ensureInitialized();
  });

  for (final locale in [const Locale('en', 'US'), const Locale('fa')]) {
    for (final brightness in Brightness.values) {
      testWidgets('update banner fits and works: $locale $brightness',
          (tester) async {
        var updates = 0;
        var closes = 0;
        await tester.pumpWidget(
          EasyLocalization(
            supportedLocales: const [Locale('en', 'US'), Locale('fa')],
            path: 'assets/translations',
            startLocale: locale,
            fallbackLocale: const Locale('en', 'US'),
            useFallbackTranslations: true,
            saveLocale: false,
            assetLoader: const TestBundleAssetLoader(),
            child: Builder(
              builder: (context) => MaterialApp(
                locale: context.locale,
                localizationsDelegates: context.localizationDelegates,
                supportedLocales: context.supportedLocales,
                theme: ThemeData(brightness: brightness),
                home: Scaffold(
                  body: MediaQuery(
                    data: MediaQuery.of(context).copyWith(
                      textScaler: const TextScaler.linear(1.3),
                    ),
                    child: Align(
                      alignment: Alignment.topLeft,
                      child: SizedBox(
                        width: 200,
                        child: SidebarUpgradeApplicationButton(
                          onUpdateButtonTap: () => updates++,
                          onCloseButtonTap: () => closes++,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await tester.tap(find.byType(TextButton));
        final closeLabel = locale.languageCode == 'fa'
            ? 'بستن اعلان به‌روزرسانی'
            : 'Dismiss update notification';
        await tester.tap(find.byTooltip(closeLabel));
        expect(updates, 1);
        expect(closes, 1);
      });
    }
  }
}
