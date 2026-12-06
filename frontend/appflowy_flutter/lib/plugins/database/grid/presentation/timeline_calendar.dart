import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:shamsi_date/shamsi_date.dart';

/// A civil-day axis is stable across daylight-saving changes. Calendar
/// boundaries and date labels follow the active locale; stored timestamps stay
/// intact.
class TimelineCalendar {
  static bool hourly(TimelineScale scale) =>
      scale == TimelineScale.hours || scale == TimelineScale.day;

  static DateTime day(DateTime date) => DateTime(date.year, date.month, date.day);
  static DateTime addDays(DateTime date, int days) =>
      DateTime(date.year, date.month, date.day + days);

  static DateTime addMonths(
    DateTime date,
    int months, {
    bool persian = true,
  }) {
    if (!persian) return DateTime(date.year, date.month + months);

    final j = Jalali.fromDateTime(date);
    final absolute = j.year * 12 + j.month - 1 + months;
    return Jalali(absolute ~/ 12, absolute % 12 + 1).toDateTime();
  }

  static DateTime start(
    DateTime date,
    TimelineScale scale, {
    bool persian = true,
  }) {
    if (hourly(scale)) return day(date);
    if (scale == TimelineScale.week || scale == TimelineScale.biWeek) {
      return addDays(day(date), -((date.weekday + 1) % 7));
    }
    if (!persian) {
      final month = switch (scale) {
        TimelineScale.year || TimelineScale.fiveYears => 1,
        TimelineScale.quarter => ((date.month - 1) ~/ 3) * 3 + 1,
        _ => date.month,
      };
      return DateTime(date.year, month);
    }

    final j = Jalali.fromDateTime(date);
    final month = switch (scale) {
      TimelineScale.year || TimelineScale.fiveYears => 1,
      TimelineScale.quarter => ((j.month - 1) ~/ 3) * 3 + 1,
      _ => j.month,
    };
    return Jalali(j.year, month).toDateTime();
  }

  static DateTime advance(
    DateTime start,
    TimelineScale scale,
    int direction, {
    bool persian = true,
  }) =>
      switch (scale) {
        TimelineScale.hours || TimelineScale.day => addDays(start, direction),
        TimelineScale.week => addDays(start, direction * 7),
        TimelineScale.biWeek => addDays(start, direction * 14),
        TimelineScale.month => addMonths(start, direction, persian: persian),
        TimelineScale.quarter =>
          addMonths(start, direction * 3, persian: persian),
        TimelineScale.year =>
          addMonths(start, direction * 12, persian: persian),
        TimelineScale.fiveYears =>
          addMonths(start, direction * 60, persian: persian),
      };

  static double dayWidth(TimelineScale scale) => switch (scale) {
    TimelineScale.hours => 2400,
    TimelineScale.day => 1152,
    TimelineScale.week => 104,
    TimelineScale.biWeek => 68,
    TimelineScale.month => 36,
    TimelineScale.quarter => 18,
    TimelineScale.year => 8,
    TimelineScale.fiveYears => 2.4,
  };

  static double dayOffset(DateTime start, DateTime date, {bool timed = false}) {
    final days = DateTime.utc(date.year, date.month, date.day)
        .difference(DateTime.utc(start.year, start.month, start.day)).inDays;
    return days + (timed ? (date.hour * 60 + date.minute + date.second / 60) / 1440 : .5);
  }

  static String digits(String value) => value.replaceAllMapped(RegExp(r'[0-9]'),
      (m) => '۰۱۲۳۴۵۶۷۸۹'[int.parse(m.group(0)!)],);

  /// Keep date-only tasks date-only. Hourly edits preserve the minute offset.
  static DateTime shift(DateTime date, int delta, {required bool hourly}) =>
      DateTime(date.year, date.month, date.day + (hourly ? 0 : delta),
        date.hour + (hourly ? delta : 0), date.minute, date.second,);

  static String dateLabel(
    DateTime date, {
    bool includeTime = false,
    bool persian = true,
  }) {
    final time = includeTime
        ? ' ${date.hour.toString().padLeft(2, '0')}:${date.minute.toString().padLeft(2, '0')}'
        : '';
    if (!persian) {
      return '${date.year}/${date.month.toString().padLeft(2, '0')}/${date.day.toString().padLeft(2, '0')}$time';
    }

    final j = Jalali.fromDateTime(date);
    return digits('${j.year}/${j.month.toString().padLeft(2, '0')}/${j.day.toString().padLeft(2, '0')}$time');
  }
}
