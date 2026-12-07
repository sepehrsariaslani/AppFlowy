import 'dart:convert';

import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/grid/presentation/timeline_calendar.dart';
import 'package:appflowy/plugins/database/grid/presentation/timeline_geometry.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shamsi_date/shamsi_date.dart';

void main() {
  test('all eight timeline scales preserve saved names and settings', () {
    expect(TimelineScale.values.length, 8);
    for (final scale in TimelineScale.values) {
      final settings = TimelineViewSettings(scale: scale, showTable: false,
        showPageIcon: false, showSourceTitle: true, groupFieldId: 'status', colorFieldId: 'priority',);
      final restored = TimelineViewSettings.fromExtra(jsonEncode({
        appFlowyTimelineViewSettingsKey: settings.toJson(),
      }),);
      expect(restored.scale, scale);
      expect(restored.showTable, isFalse);
      expect(restored.showPageIcon, isFalse);
      expect(restored.showSourceTitle, isTrue);
      expect(restored.groupFieldId, 'status');
      expect(restored.colorFieldId, 'priority');
      expect(restored.copyWith(clearGroupFieldId: true).groupFieldId, isNull);
      expect(restored.copyWith(clearColorFieldId: true).colorFieldId, isNull);
    }
  });

  test('old timeline settings preserve previous defaults', () {
    final old = TimelineViewSettings.fromExtra('{}');
    expect(old.scale, TimelineScale.month);
    expect(old.showTable, isTrue);
    expect(old.showPageIcon, isTrue);
    expect(old.showSourceTitle, isFalse);
    expect(old.groupFieldId, isNull);
  });

  test('Persian weeks begin on Saturday and two-week range is 14 civil days', () {
    final date = DateTime(2026, 12, 1, 15, 20);
    final start = TimelineCalendar.start(date, TimelineScale.biWeek);
    expect(start.weekday, DateTime.saturday);
    expect(start.hour, 0);
    final end = TimelineCalendar.advance(start, TimelineScale.biWeek, 1);
    expect(TimelineGeometry.daysBetween(start, end), 14);
    expect(TimelineCalendar.advance(end, TimelineScale.biWeek, -1), start);
  });

  test('Persian month lengths and leap Esfand are preserved', () {
    final leap = Jalali(1399, 12).toDateTime();
    final ordinary = Jalali(1400, 12).toDateTime();
    expect(TimelineGeometry.daysBetween(leap,
      TimelineCalendar.advance(leap, TimelineScale.month, 1),), 30,);
    expect(TimelineGeometry.daysBetween(ordinary,
      TimelineCalendar.advance(ordinary, TimelineScale.month, 1),), 29,);
    expect(Jalali.fromDateTime(TimelineCalendar.advance(leap, TimelineScale.month, 1)), Jalali(1400, 1));
  });

  test('quarter, year and five-year range follow Jalali boundaries', () {
    final date = Jalali(1405, 8, 15).toDateTime();
    final quarter = TimelineCalendar.start(date, TimelineScale.quarter);
    expect(Jalali.fromDateTime(quarter), Jalali(1405, 7));
    expect(Jalali.fromDateTime(TimelineCalendar.advance(quarter, TimelineScale.quarter, 1)), Jalali(1405, 10));
    final year = TimelineCalendar.start(date, TimelineScale.year);
    expect(Jalali.fromDateTime(year), Jalali(1405, 1));
    expect(Jalali.fromDateTime(TimelineCalendar.advance(year, TimelineScale.fiveYears, 1)), Jalali(1410, 1));
  });

  test('hourly zoom uses minute offsets while date-only tasks retain day snapping', () {
    final start = DateTime(2026, 12, 1);
    final date = DateTime(2026, 12, 1, 9, 30);
    expect(TimelineCalendar.dayOffset(start, date, timed: true), closeTo(9.5 / 24, 1e-10));
    expect(TimelineCalendar.dayOffset(start, date), .5);
    expect(TimelineCalendar.shift(date, 3, hourly: true), DateTime(2026, 12, 1, 12, 30));
    expect(TimelineCalendar.shift(date, 2, hourly: false), DateTime(2026, 12, 3, 9, 30));
    expect(TimelineCalendar.dayWidth(TimelineScale.hours) / 24, 100);
    expect(TimelineCalendar.dayWidth(TimelineScale.day) / 24, 48);
  });

  test('time labels use Persian dates and digits', () {
    final date = Jalali(1405, 9, 10).toDateTime();
    expect(TimelineCalendar.dateLabel(date), '۱۴۰۵/۰۹/۱۰');
    final timed = DateTime(date.year, date.month, date.day, 9, 5);
    expect(TimelineCalendar.dateLabel(timed, includeTime: true), '۱۴۰۵/۰۹/۱۰ ۰۹:۰۵');
  });
}
