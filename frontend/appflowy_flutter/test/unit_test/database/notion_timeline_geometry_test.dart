import 'dart:convert';

import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/grid/presentation/timeline_geometry.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('calendar day offsets remain independent of timezone and DST', () {
    expect(TimelineGeometry.daysBetween(DateTime(2026, 3, 28), DateTime(2026, 3, 30)), 2);
    expect(TimelineGeometry.daysBetween(DateTime(2026, 12, 31), DateTime(2027, 1, 1)), 1);
  });

  test('today marker and centered scroll follow the same scale', () {
    final geometry = TimelineGeometry(start: DateTime(2026, 12, 1), dayCount: 31, dayWidth: 36);
    expect(geometry.centerOfDay(DateTime(2026, 12, 1)), 18);
    expect(geometry.centerOfDay(DateTime(2026, 12, 10)), 342);
    expect(geometry.centerOfDay(DateTime(2027, 1, 1)), isNull);
    expect(geometry.scrollToDate(DateTime(2026, 12, 10), 200, 916), 242);
    expect(geometry.scrollToDate(DateTime(2026, 12, 1), 200, 916), 0);
    expect(geometry.scrollToDate(DateTime(2026, 12, 31), 200, 916), 916);
  });

  test('off-range arrows stay usable at year zoom', () {
    final geometry = TimelineGeometry(start: DateTime(2026), dayCount: 365, dayWidth: 8);
    expect(geometry.offRangeMarker(before: true), (0.0, 28.0));
    expect(geometry.offRangeMarker(before: false), (2892.0, 28.0));
  });

  test('table visibility defaults to visible and round trips old settings', () {
    expect(TimelineViewSettings.fromExtra('').showTable, isTrue);
    final settings = TimelineViewSettings.fromExtra(jsonEncode({
      appFlowyTimelineViewSettingsKey: {'scale': 'quarter', 'date_field_id': 'date'},
    }),);
    expect(settings.showTable, isTrue);
    final hidden = settings.copyWith(showTable: false);
    final reloaded = TimelineViewSettings.fromExtra(jsonEncode({
      appFlowyTimelineViewSettingsKey: hidden.toJson(),
    }),);
    expect(reloaded.showTable, isFalse);
    expect(reloaded.scale, TimelineScale.quarter);
    expect(reloaded.dateFieldId, 'date');
  });
}
