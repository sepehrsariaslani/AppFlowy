import 'dart:math' as math;

/// Timeline x coordinates represent calendar days, not elapsed 24-hour
/// durations. This keeps the grid aligned across daylight-saving changes.
class TimelineGeometry {
  const TimelineGeometry({
    required this.start,
    required this.dayCount,
    required this.dayWidth,
  });

  final DateTime start;
  final int dayCount;
  final double dayWidth;

  static int daysBetween(DateTime a, DateTime b) =>
      DateTime.utc(b.year, b.month, b.day)
          .difference(DateTime.utc(a.year, a.month, a.day)).inDays;

  /// Civil day at the visible chart's physical left edge (the time axis is LTR).
  DateTime dayAtOffset(double? offset) {
    if (offset == null || !offset.isFinite || offset <= 0 ||
        !dayWidth.isFinite || dayWidth <= 0 || dayCount < 1) {
      return DateTime(start.year, start.month, start.day);
    }
    final index = (offset / dayWidth).clamp(0.0, (dayCount - 1).toDouble()).floor();
    return DateTime(start.year, start.month, start.day + index);
  }

  /// The physical viewport may be scrolled within a fixed civil-day window.
  /// In-window jumps can reuse it without changing the scale or range.
  bool containsDay(DateTime date) {
    if (dayCount < 1 || !dayWidth.isFinite || dayWidth <= 0) return false;
    final index = daysBetween(start, date);
    return index >= 0 && index < dayCount;
  }

  double? centerOfDay(DateTime date) {
    final index = daysBetween(start, date);
    return index >= 0 && index < dayCount ? (index + .5) * dayWidth : null;
  }

  double scrollToDate(DateTime date, double viewport, double maxExtent) {
    final index = daysBetween(start, date);
    final offset = (index + .5) * dayWidth - viewport / 2;
    return offset.clamp(0.0, math.max(0.0, maxExtent)).toDouble();
  }

  /// Marker width is independent of date zoom, so a year-scale off-range
  /// arrow remains a usable control rather than an eight-pixel target.
  (double, double) offRangeMarker({required bool before, double preferredWidth = 28}) {
    final total = math.max(0.0, dayCount * dayWidth).toDouble();
    final width = math.min(total, preferredWidth).toDouble();
    return (before ? 0.0 : total - width, width);
  }
}
