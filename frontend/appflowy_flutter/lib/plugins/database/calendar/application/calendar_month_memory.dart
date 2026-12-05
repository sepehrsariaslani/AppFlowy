import 'dart:convert';

import 'package:shamsi_date/shamsi_date.dart';

String? calendarMonthKey({
  required String accountId,
  required String? workspaceId,
  required String viewId,
}) {
  if (accountId.isEmpty || accountId == '0' ||
      workspaceId == null || workspaceId.isEmpty || viewId.isEmpty) {
    return null;
  }
  return 'hambaft.calendar-anchor.v1:${jsonEncode([accountId, workspaceId, viewId])}';
}

String? formatCalendarMonthAnchor(DateTime date) {
  if (date.year < 1 || date.year > 9999) return null;
  return '${date.year.toString().padLeft(4, '0')}-'
      '${date.month.toString().padLeft(2, '0')}-'
      '${date.day.toString().padLeft(2, '0')}';
}

DateTime? parseCalendarMonthAnchor(String? raw) {
  if (raw == null || !RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(raw)) return null;
  final parts = raw.split('-').map(int.parse).toList();
  final day = DateTime(parts[0], parts[1], parts[2], 12);
  return formatCalendarMonthAnchor(day) == raw ? day : null;
}

int? calendarPageForMonthAnchor(DateTime date, {required bool isPersian, required int lastPage}) {
  try {
    final jalali = isPersian ? Jalali.fromDateTime(date) : null;
    final page = ((jalali?.year ?? date.year) - 1) * 12 + (jalali?.month ?? date.month) - 1;
    return page >= 0 && page <= lastPage ? page : null;
  } catch (_) {
    // The local civil date may be outside shamsi_date's representable interval.
    return null;
  }
}

/// One mounted calendar may attach to its first known session. A later account
/// or workspace switch invalidates delayed callbacks and never reuses the mount.
class CalendarMonthSession {
  String? _key;
  bool _detached = false;
  int _revision = 0;
  bool _navigated = false;

  String? get key => _key;
  int get revision => _revision;
  bool get canRestore => !_navigated;

  bool observe(String? next) {
    if (_detached || _key == next) return false;
    _revision++;
    if (_key != null) {
      detach();
      return false;
    }
    _key = next;
    return next != null;
  }

  void navigate() {
    _navigated = true;
    _revision++;
  }

  bool matches(String key, int revision) => _key == key && _revision == revision;

  void detach() {
    _detached = true;
    _key = null;
    _revision++;
  }
}
