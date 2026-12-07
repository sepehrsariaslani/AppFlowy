import 'package:appflowy/plugins/database/calendar/application/calendar_bloc.dart';
import 'package:appflowy/plugins/database/calendar/application/calendar_grid_date.dart';
import 'package:appflowy/plugins/database/calendar/presentation/calendar_route_lifecycle.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:calendar_view/calendar_view.dart';
import 'package:fixnum/fixnum.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('calendar event state', () {
    test('nullable event wrappers and nullable IDs do not crash updates', () {
      final valid = _eventData('row-1', DateTime(2026, 3, 7));
      final nullable = CalendarEventData<CalendarDayEvent>(
        date: DateTime(2026, 3, 7),
        title: 'nullable',
        event: null,
      );

      expect(upsertCalendarEvent([valid], nullable), [valid]);
      expect(removeCalendarEvents([valid, nullable], ['row-1']), isEmpty);
      expect(calendarEventsFromSnapshot([nullable, valid]), [valid]);
    });

    test(
        'successful date clear removes an event but failed lookup preserves it',
        () {
      final valid = _eventData('row-1', DateTime(2026, 3, 7));

      expect(
        calendarEventLoadShouldRemove(succeeded: true, event: null),
        isTrue,
      );
      expect(
        calendarEventLoadShouldRemove(succeeded: false, event: null),
        isFalse,
      );
      expect(
        calendarEventLoadShouldRemove(succeeded: true, event: valid),
        isFalse,
      );
      final afterClear = calendarEventLoadShouldRemove(
        succeeded: true,
        event: null,
      )
          ? removeCalendarEvents([valid], ['row-1'])
          : [valid];
      final afterFailedLookup = calendarEventLoadShouldRemove(
        succeeded: false,
        event: null,
      )
          ? removeCalendarEvents([valid], ['row-1'])
          : [valid];
      expect(afterClear, isEmpty);
      expect(afterFailedLookup, [valid]);
    });

    test('hidden inserted rows remove previously visible calendar rows', () {
      final visible = _eventData('row-1', DateTime(2026, 3, 7));
      final hidden = InsertedRowPB(
        rowMeta: RowMetaPB(id: 'row-1'),
        isHiddenInView: true,
      );

      expect(calendarInsertedRowShouldRemove(hidden), isTrue);
      final afterVisibilityChange = calendarInsertedRowShouldRemove(hidden)
          ? removeCalendarEvents([visible], [hidden.rowMeta.id])
          : [visible];
      expect(afterVisibilityChange, isEmpty);
      expect(
        applyCalendarEventOverrides([visible], {hidden.rowMeta.id: null}),
        isEmpty,
      );
    });

    test(
        'move replaces by row ID and load snapshots retain newer deletes and moves',
        () {
      final original = _eventData('row-1', DateTime(2026, 3, 7));
      final moved = _eventData('row-1', DateTime(2026, 3, 9));
      final deleted = _eventData('row-2', DateTime(2026, 3, 7));
      final created = _eventData('row-3', DateTime(2026, 3, 8));

      final afterMove = upsertCalendarEvent([original], moved);
      expect(afterMove, hasLength(1));
      expect(afterMove.single.date, moved.date);
      expect(upsertCalendarEvent([], created), [created]);

      final merged = applyCalendarEventOverrides(
        [original, deleted],
        {'row-1': moved, 'row-2': null, 'row-3': created},
      );
      expect(merged.map((event) => event.event?.eventId).toSet(),
          {'row-1', 'row-3'},);
      expect(
        merged.singleWhere((event) => event.event?.eventId == 'row-1').date,
        moved.date,
      );
    });
  });

  test('calendar cell dates advance by civil day across DST transitions', () {
    final beforeSpringChange = DateTime(2026, 3, 7);
    expect(calendarGridCellDate(beforeSpringChange, 1), DateTime(2026, 3, 8));
    expect(calendarGridCellDate(beforeSpringChange, 2), DateTime(2026, 3, 9));

    final beforeFallChange = DateTime(2026, 10, 31);
    expect(calendarGridCellDate(beforeFallChange, 1), DateTime(2026, 11, 1));
    expect(calendarGridCellDate(beforeFallChange, 2), DateTime(2026, 11, 2));
  });

  test('mobile route owner invalidation is one-shot', () {
    final lifecycle = CalendarRouteLifecycle();
    var invalidations = 0;
    lifecycle.addListener(() => invalidations++);

    lifecycle.invalidate();
    lifecycle.invalidate();

    expect(lifecycle.isActive, isFalse);
    expect(invalidations, 1);
  });

  test('mobile route invalidates when an active workspace becomes null', () {
    final lifecycle = CalendarRouteLifecycle();
    var invalidations = 0;
    lifecycle.addListener(() => invalidations++);

    lifecycle.observeWorkspaceId(null);
    lifecycle.observeWorkspaceId('workspace-a');
    expect(lifecycle.isActive, isTrue);

    lifecycle.observeWorkspaceId(null);

    expect(lifecycle.isActive, isFalse);
    expect(invalidations, 1);
  });
}

CalendarEventData<CalendarDayEvent> _eventData(
  String rowId,
  DateTime date,
) {
  final rowMeta = RowMetaPB(id: rowId);
  final eventPB = CalendarEventPB.create()
    ..rowMeta = rowMeta
    ..dateFieldId = 'date-field'
    ..timestamp = Int64(date.millisecondsSinceEpoch ~/ 1000);
  final event = CalendarDayEvent(
    event: eventPB,
    eventId: rowId,
    dateFieldId: 'date-field',
    date: date,
  );
  return CalendarEventData<CalendarDayEvent>(
    date: date,
    title: rowId,
    event: event,
  );
}
