import 'dart:convert';

import 'package:appflowy/plugins/database/grid/presentation/feed_load_more_button.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FeedTranslationLoader extends AssetLoader {
  const _FeedTranslationLoader(this.translations);

  final Map<String, Map<String, dynamic>> translations;

  @override
  Future<Map<String, dynamic>> load(String path, Locale locale) async =>
      translations[locale.languageCode]!;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late _FeedTranslationLoader loader;

  setUpAll(() async {
    SharedPreferences.setMockInitialValues({});
    await EasyLocalization.ensureInitialized();
    const files = {'en': 'en-US', 'fa': 'fa'};
    final translations = <String, Map<String, dynamic>>{};
    for (final entry in files.entries) {
      final source = await rootBundle.loadString(
        'assets/translations/${entry.value}.json',
      );
      translations[entry.key] = jsonDecode(source) as Map<String, dynamic>;
    }
    loader = _FeedTranslationLoader(translations);
  });

  testWidgets('Feed load more localizes scoped counts in Persian RTL',
      (tester) async {
    var taps = 0;
    await _pumpFeedAction(tester, const Locale('fa'), loader, () => taps++);
    final label = find.text('نمایش موارد بیشتر (۱۹۵۰)');
    expect(label, findsOneWidget);
    expect(Directionality.of(tester.element(label)), TextDirection.rtl);
    expect(taps, 0);

    await tester.tap(find.byType(TextButton));
    await tester.pumpAndSettle();
    expect(taps, 1);
    expect(find.text('نمایش موارد بیشتر (۱)'), findsOneWidget);
    expect(label, findsNothing);
  });

  testWidgets('Feed load more retains English label and ungrouped digits',
      (tester) async {
    await _pumpFeedAction(tester, const Locale('en', 'US'), loader, () {});
    final label = find.text('Load more pages (1950)');
    expect(label, findsOneWidget);
    expect(Directionality.of(tester.element(label)), TextDirection.ltr);
  });
}

Future<void> _pumpFeedAction(
  WidgetTester tester,
  Locale locale,
  _FeedTranslationLoader loader,
  VoidCallback onPressed,
) async {
  var count = 1950;
  await tester.runAsync(() async {
    await tester.pumpWidget(
      EasyLocalization(
        supportedLocales: const [Locale('en', 'US'), Locale('fa')],
        startLocale: locale,
        fallbackLocale: const Locale('en', 'US'),
        path: 'assets/translations',
        saveLocale: false,
        assetLoader: loader,
        child: Builder(
          builder: (context) => MaterialApp(
            locale: context.locale,
            supportedLocales: context.supportedLocales,
            localizationsDelegates: context.localizationDelegates,
            home: Scaffold(
              body: StatefulBuilder(
                builder: (context, setState) => FeedLoadMoreButton(
                  remainingRows: count,
                  onPressed: () {
                    onPressed();
                    setState(() => count = 1);
                  },
                ),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  });
}
