import 'dart:convert';

import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _TimelineAssetLoader extends AssetLoader {
  const _TimelineAssetLoader(this.translations);

  final Map<String, Map<String, dynamic>> translations;

  @override
  Future<Map<String, dynamic>> load(String path, Locale locale) {
    // Easy Localization combines loaders with Future.wait, which expects
    // callbacks to run after registration, not inline as in SynchronousFuture.
    return Future.value(translations[locale.languageCode]!);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late _TimelineAssetLoader loader;
  setUpAll(() async {
    SharedPreferences.setMockInitialValues({});
    await EasyLocalization.ensureInitialized();
    const files = {'en': 'en-US', 'fa': 'fa'};
    final translations = <String, Map<String, dynamic>>{};
    for (final entry in files.entries) {
      final source = await rootBundle.loadString('assets/translations/${entry.value}.json');
      final messages = jsonDecode(source) as Map<String, dynamic>;
      expect(
        messages['databaseTimeline'],
        contains('manageInCalendar'),
        reason: 'The bundled ${entry.value} timeline locale must be complete',
      );
      translations[entry.key] = messages;
    }
    loader = _TimelineAssetLoader(translations);
  });

  testWidgets('Timeline controls use English text and left-to-right layout', (
    tester,
  ) async {
    await _pumpTimelineLabels(tester, const Locale('en', 'US'), loader);

    expect(
      tester.widgetList<Text>(find.byType(Text)).map((text) => text.data).toList(),
      contains('Manage in Calendar'),
      reason: 'Rendered timeline labels after the localization delegate settles',
    );
    expect(find.text('Could not read dates for 3 rows.'), findsOneWidget);
    expect(find.text('Hours'), findsOneWidget);
    expect(find.text('Group by'), findsOneWidget);
    expect(find.text('Complete'), findsOneWidget);
    expect(find.text('Expand subtasks'), findsOneWidget);
    expect(
      Directionality.of(tester.element(find.text('Manage in Calendar'))),
      TextDirection.ltr,
    );
  });

  testWidgets('Timeline controls use Persian text and right-to-left layout', (
    tester,
  ) async {
    await _pumpTimelineLabels(tester, const Locale('fa'), loader);

    expect(
      tester.widgetList<Text>(find.byType(Text)).map((text) => text.data).toList(),
      contains('مدیریت در تقویم'),
      reason: 'Rendered timeline labels after the localization delegate settles',
    );
    expect(find.text('خواندن تاریخ ۳ ردیف ناموفق بود.'), findsOneWidget);
    expect(find.text('ساعت‌ها'), findsOneWidget);
    expect(find.text('گروه‌بندی'), findsOneWidget);
    expect(find.text('انجام‌شده'), findsOneWidget);
    expect(find.text('باز کردن زیرمجموعه‌ها'), findsOneWidget);
    expect(
      Directionality.of(tester.element(find.text('مدیریت در تقویم'))),
      TextDirection.rtl,
    );
  });
}

Future<void> _pumpTimelineLabels(
  WidgetTester tester,
  Locale locale,
  _TimelineAssetLoader loader,
) async {
  // Let Flutter's internationalization delegates finish asynchronous data loads.
  await tester.runAsync(() async {
    await tester.pumpWidget(
      EasyLocalization(
      supportedLocales: const [Locale('en', 'US'), Locale('fa')],
      startLocale: locale,
      path: 'assets/translations',
      fallbackLocale: const Locale('en', 'US'),
      useFallbackTranslations: true,
      saveLocale: false,
      assetLoader: loader,
      child: Builder(
        builder: (context) => MaterialApp(
          locale: context.locale,
          supportedLocales: context.supportedLocales,
          localizationsDelegates: context.localizationDelegates,
          home: Builder(
            builder: (context) => Scaffold(
              body: Column(
                children: [
                  Text('databaseTimeline.manageInCalendar'.tr(context: context)),
                  Text(
                    'databaseTimeline.dateReadFailed'.tr(
                      context: context,
                      namedArgs: {
                        'count': locale.languageCode == 'fa' ? '۳' : '3',
                      },
                    ),
                  ),
                  Text('databaseTimeline.scale_hours'.tr(context: context)),
                  Text('databaseTimeline.groupBy'.tr(context: context)),
                  Text('databaseTimeline.completed'.tr(context: context)),
                  Text('databaseTimeline.expandSubtasks'.tr(context: context)),
                ],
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
