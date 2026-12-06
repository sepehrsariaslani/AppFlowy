import 'package:appflowy/plugins/database/grid/presentation/timeline_geometry.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('opens at the civil date visible after scrolling an extended timeline', () {
    final geometry = TimelineGeometry(
      start: DateTime(2026, 3, 19),
      dayCount: 31,
      dayWidth: 36,
    );
    expect(geometry.dayAtOffset(35.999), DateTime(2026, 3, 19));
    expect(geometry.dayAtOffset(36.0), DateTime(2026, 3, 20));
    expect(geometry.dayAtOffset(36.0 * 13 + 12.5), DateTime(2026, 4, 1));
  });

  test('keeps the same civil day on an hourly scale and handles DST', () {
    final geometry = TimelineGeometry(
      start: DateTime(2024, 3, 9),
      dayCount: 5,
      dayWidth: 1152,
    );
    expect(geometry.dayAtOffset(1152.0 * 1.5), DateTime(2024, 3, 10));
    expect(geometry.dayAtOffset(1152.0 * 2), DateTime(2024, 3, 11));
  });

  test('reuses its civil window for nearby dates but excludes its end', () {
    final geometry = TimelineGeometry(
      start: DateTime(2024, 3, 9),
      dayCount: 5,
      dayWidth: 1152,
    );
    expect(geometry.containsDay(DateTime(2024, 3, 9)), isTrue);
    expect(geometry.containsDay(DateTime(2024, 3, 10, 23, 59)), isTrue);
    expect(geometry.containsDay(DateTime(2024, 3, 13, 23, 59)), isTrue);
    expect(geometry.containsDay(DateTime(2024, 3, 14)), isFalse);
    expect(geometry.containsDay(DateTime(2024, 3, 8, 23, 59)), isFalse);
    expect(geometry.containsDay(DateTime(1990, 1, 1)), isFalse);
    expect(geometry.containsDay(DateTime(2045, 1, 1)), isFalse);
    expect(
      TimelineGeometry(start: geometry.start, dayCount: 5, dayWidth: 0)
          .containsDay(geometry.start),
      isFalse,
    );
  });

  test('clamps overscroll and falls back for unattached or invalid geometry', () {
    final start = DateTime(2026, 1, 1);
    final geometry = TimelineGeometry(start: start, dayCount: 3, dayWidth: 20);
    expect(geometry.dayAtOffset(-20), start);
    expect(geometry.dayAtOffset(null), start);
    expect(geometry.dayAtOffset(double.nan), start);
    expect(geometry.dayAtOffset(999), DateTime(2026, 1, 3));
    expect(TimelineGeometry(start: start, dayCount: 0, dayWidth: 0).dayAtOffset(10), start);
  });
}
