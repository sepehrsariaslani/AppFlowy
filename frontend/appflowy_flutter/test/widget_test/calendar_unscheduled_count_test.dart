import 'dart:convert';

import 'package:appflowy/plugins/database/calendar/presentation/calendar_unscheduled_count.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _CalendarTranslationLoader extends AssetLoader {
  const _CalendarTranslationLoader(this.translations);

  final Map<String, Map<String, dynamic>> translations;

  @override
  Future<Map<String, dynamic>> load(String path, Locale locale) async =>
      translations[locale.languageCode]!;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late _CalendarTranslationLoader loader;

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
    loader = _CalendarTranslationLoader(translations);
  });

  testWidgets('shows Persian counts in the label and tooltip', (tester) async {
    await _pumpCounts(tester, const Locale('fa'), loader);

    final label = find.text('بدون تاریخ (۱۲)');
    expect(label, findsOneWidget);
    expect(Directionality.of(tester.element(label)), TextDirection.rtl);
    expect(find.text('بدون تاریخ (۰)'), findsOneWidget);
    expect(
      tester.widgetList<FlowyTooltip>(find.byType(FlowyTooltip)).map(
            (tooltip) => tooltip.message,
          ),
      containsAll(<String>[
        '۱۲ رویداد زمان‌بندی‌نشده',
        'رویدادهای زمان‌بندی‌نشده اینجا نمایش داده می‌شوند',
      ]),
    );
  });

  testWidgets('keeps English digits and singular tooltip', (tester) async {
    await _pumpCounts(tester, const Locale('en', 'US'), loader);

    final label = find.text('No Date (1)');
    expect(label, findsOneWidget);
    expect(Directionality.of(tester.element(label)), TextDirection.ltr);
    expect(
      tester.widgetList<FlowyTooltip>(find.byType(FlowyTooltip)).map(
            (tooltip) => tooltip.message,
          ),
      contains('1 unscheduled event'),
    );
  });
}

Future<void> _pumpCounts(
  WidgetTester tester,
  Locale locale,
  _CalendarTranslationLoader loader,
) async {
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
            home: const Scaffold(
              body: Column(
                children: [
                  CalendarUnscheduledCount(count: 0),
                  CalendarUnscheduledCount(count: 1),
                  CalendarUnscheduledCount(count: 12),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  });
}
