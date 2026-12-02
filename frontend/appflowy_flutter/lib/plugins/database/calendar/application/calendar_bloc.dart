import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/plugins/database/application/cell/cell_cache.dart';
import 'package:appflowy/plugins/database/application/defines.dart';
import 'package:appflowy/plugins/database/application/field/field_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-error/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-user/user_profile.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:calendar_view/calendar_view.dart';
import 'package:fixnum/fixnum.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:freezed_annotation/freezed_annotation.dart';

import '../../application/database_controller.dart';
import '../../application/row/row_cache.dart';

part 'calendar_bloc.freezed.dart';

class CalendarBloc extends Bloc<CalendarEvent, CalendarState> {
  CalendarBloc({required this.databaseController})
      : super(CalendarState.initial()) {
    _dispatch();
  }

  final DatabaseController databaseController;
  Map<String, FieldInfo> fieldInfoByFieldId = {};

  // Getters
  String get viewId => databaseController.viewId;
  FieldController get fieldController => databaseController.fieldController;
  CellMemCache get cellCache => databaseController.rowCache.cellCache;
  RowCache get rowCache => databaseController.rowCache;

  UserProfilePB? _userProfile;
  UserProfilePB? get userProfile => _userProfile;

  DatabaseCallbacks? _databaseCallbacks;
  DatabaseLayoutSettingCallbacks? _layoutSettingCallbacks;
  final Map<String, CalendarEventData<CalendarDayEvent>?> _eventOverrides = {};
  int _allEventsLoadGeneration = 0;

  @override
  Future<void> close() async {
    databaseController.removeListener(
      onDatabaseChanged: _databaseCallbacks,
      onLayoutSettingsChanged: _layoutSettingCallbacks,
    );
    _databaseCallbacks = null;
    _layoutSettingCallbacks = null;
    await super.close();
  }

  void _dispatch() {
    on<CalendarEvent>(
      (event, emit) async {
        await event.when(
          initial: () async {
            final result = await UserEventGetUserProfile().send();
            result.fold(
              (profile) => _userProfile = profile,
              (err) => Log.error('Failed to get user profile: $err'),
            );

            _startListening();
            await _openDatabase(emit);
            _loadAllEvents();
          },
          didReceiveCalendarSettings: (CalendarLayoutSettingPB settings) {
            // If the field id changed, reload all events
            if (state.settings?.fieldId != settings.fieldId) {
              _eventOverrides.clear();
              _loadAllEvents();
            }
            emit(state.copyWith(settings: settings));
          },
          didReceiveDatabaseUpdate: (DatabasePB database) {
            emit(state.copyWith(database: database));
          },
          didLoadAllEvents: (events) {
            final calenderEvents = applyCalendarEventOverrides(
              calendarEventsFromSnapshot(
                _calendarEventDataFromEventPBs(events),
              ),
              _eventOverrides,
            );
            emit(
              state.copyWith(
                allEvents: calenderEvents,
              ),
            );
          },
          createEvent: (DateTime date) async {
            await _createEvent(date);
          },
          duplicateEvent: (String viewId, String rowId) async {
            if (viewId != this.viewId || !await _canEditView()) return;
            final result = await RowBackendService.duplicateRow(viewId, rowId);
            result.fold(
              (_) => null,
              (e) => Log.error('Failed to duplicate event: $e', e),
            );
          },
          deleteEvent: (String viewId, String rowId) async {
            if (viewId != this.viewId || !await _canEditView()) return;
            final result = await RowBackendService.deleteRows(viewId, [rowId]);
            result.fold(
              (_) => null,
              (e) => Log.error('Failed to delete event: $e', e),
            );
          },
          newEventPopupDisplayed: () {
            emit(state.copyWith(editingEvent: null));
          },
          moveEvent: (CalendarDayEvent event, DateTime date) async {
            await _moveEvent(event, date);
          },
          didCreateEvent: (CalendarEventData<CalendarDayEvent> event) {
            emit(state.copyWith(editingEvent: event));
          },
          updateCalendarLayoutSetting:
              (CalendarLayoutSettingPB layoutSetting) async {
            await _updateCalendarLayoutSetting(layoutSetting);
          },
          didUpdateEvent: (CalendarEventData<CalendarDayEvent> eventData) {
            final event = eventData.event;
            if (event == null) return;
            final isHidden = event.event.rowMeta.isHiddenInView;
            _eventOverrides[event.eventId] = isHidden ? null : eventData;
            final allEvents = isHidden
                ? removeCalendarEvents(state.allEvents, [event.eventId])
                : upsertCalendarEvent(state.allEvents, eventData);
            emit(state.copyWith(allEvents: allEvents));
          },
          didDeleteEvents: (List<RowId> deletedRowIds) {
            for (final id in deletedRowIds) {
              _eventOverrides[id] = null;
            }
            final events = removeCalendarEvents(
              state.allEvents,
              deletedRowIds,
            );
            emit(
              state.copyWith(
                allEvents: events,
              ),
            );
          },
          didReceiveEvent: (CalendarEventData<CalendarDayEvent> event) {
            final receivedEvent = event.event;
            if (receivedEvent == null) return;
            final isHidden = receivedEvent.event.rowMeta.isHiddenInView;
            _eventOverrides[receivedEvent.eventId] =
                isHidden ? null : event;
            emit(
              state.copyWith(
                allEvents: isHidden
                    ? removeCalendarEvents(
                        state.allEvents,
                        [receivedEvent.eventId],
                      )
                    : upsertCalendarEvent(state.allEvents, event),
              ),
            );
          },
          openRowDetail: (row) {
            emit(state.copyWith(openRow: row));
            emit(state.copyWith(openRow: null));
          },
        );
      },
    );
  }

  FieldInfo? _getCalendarFieldInfo(String fieldId) {
    final fieldInfos = databaseController.fieldController.fieldInfos;
    final index = fieldInfos.indexWhere(
      (element) => element.field.id == fieldId,
    );
    if (index != -1) {
      return fieldInfos[index];
    } else {
      return null;
    }
  }

  Future<void> _openDatabase(Emitter<CalendarState> emit) async {
    final result = await databaseController.open();
    result.fold(
      (database) {
        databaseController.setIsLoading(false);
        emit(
          state.copyWith(
            loadingState: LoadingState.finish(FlowyResult.success(null)),
          ),
        );
      },
      (err) => emit(
        state.copyWith(
          loadingState: LoadingState.finish(FlowyResult.failure(err)),
        ),
      ),
    );
  }

  Future<void> _createEvent(DateTime date) async {
    if (!await canCreateEvent()) {
      Log.warn('Calendar event creation is not allowed for this view');
      return;
    }
    final settings = state.settings;
    if (settings == null) {
      Log.warn('Calendar settings not found');
      return;
    }
    final dateField = _getCalendarFieldInfo(settings.fieldId);
    if (dateField != null) {
      final newRow = await RowBackendService.createRow(
        viewId: viewId,
        withCells: (builder) => builder.insertDate(dateField, date),
      ).then(
        (result) => result.fold(
          (newRow) => newRow,
          (err) {
            Log.error(err);
            return null;
          },
        ),
      );

      if (newRow != null) {
        final result = await _loadEvent(newRow.id);
        if (result.succeeded && result.event != null && !isClosed) {
          add(CalendarEvent.didCreateEvent(result.event!));
        }
      }
    }
  }

  /// Performs a fresh lock and access lookup before offering or creating a
  /// calendar row. The UI also uses this before dispatching createEvent.
  Future<bool> canCreateEvent() async {
    return _canEditView();
  }

  Future<bool> _canEditView() async {
    if (isClosed || databaseController.isDisposed) return false;

    try {
      final viewResult = await ViewBackendService.getView(viewId);
      final view = viewResult.fold((value) => value, (_) => null);
      if (view == null ||
          view.isLocked ||
          isClosed ||
          databaseController.isDisposed) {
        return false;
      }

      final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
        viewId,
        failOnLookupError: true,
      );
      if (isClosed || databaseController.isDisposed) return false;
      return access.fold(
        (level) => level == ShareAccessLevel.fullAccess ||
            level == ShareAccessLevel.readAndWrite,
        (_) => false,
      );
    } catch (error) {
      Log.error('Failed to check Calendar view access: $error');
      return false;
    }
  }

  Future<void> _moveEvent(CalendarDayEvent event, DateTime date) async {
    if (!await _canEditView()) return;
    final timestamp = _eventTimestamp(event, date);
    final payload = MoveCalendarEventPB(
      cellPath: CellIdPB(
        viewId: viewId,
        rowId: event.eventId,
        fieldId: event.dateFieldId,
      ),
      timestamp: timestamp,
    );
    return DatabaseEventMoveCalendarEvent(payload).send().then((result) {
      return result.fold(
        (_) async {
          final result = await _loadEvent(event.eventId);
          if (result.succeeded && result.event != null && !isClosed) {
            add(CalendarEvent.didUpdateEvent(result.event!));
          }
        },
        (err) {
          Log.error(err);
          return null;
        },
      );
    });
  }

  Future<void> _updateCalendarLayoutSetting(
    CalendarLayoutSettingPB layoutSetting,
  ) async {
    return databaseController.updateLayoutSetting(
      calendarLayoutSetting: layoutSetting,
    );
  }

  Future<_CalendarEventLoadResult> _loadEvent(RowId rowId) async {
    final payload = DatabaseViewRowIdPB(viewId: viewId, rowId: rowId);
    return DatabaseEventGetCalendarEvent(payload).send().fold(
      (eventPB) {
        if (!eventPB.hasTimestamp()) {
          return const _CalendarEventLoadResult.success(null);
        }
        final event = _calendarEventDataFromEventPB(eventPB);
        return event == null
            ? const _CalendarEventLoadResult.failure()
            : _CalendarEventLoadResult.success(event);
      },
      (r) {
        Log.error(r);
        return const _CalendarEventLoadResult.failure();
      },
    );
  }

  void _loadAllEvents() async {
    final generation = ++_allEventsLoadGeneration;
    final payload = CalendarEventRequestPB.create()..viewId = viewId;
    final result = await DatabaseEventGetAllCalendarEvents(payload).send();
    result.fold(
      (events) {
        if (!isClosed && generation == _allEventsLoadGeneration) {
          add(CalendarEvent.didLoadAllEvents(events.items));
        }
      },
      (r) => Log.error(r),
    );
  }

  List<CalendarEventData<CalendarDayEvent>> _calendarEventDataFromEventPBs(
    List<CalendarEventPB> eventPBs,
  ) {
    final calendarEvents = <CalendarEventData<CalendarDayEvent>>[];
    for (final eventPB in eventPBs) {
      final event = _calendarEventDataFromEventPB(eventPB);
      if (event != null) {
        calendarEvents.add(event);
      }
    }
    return calendarEvents;
  }

  CalendarEventData<CalendarDayEvent>? _calendarEventDataFromEventPB(
    CalendarEventPB eventPB,
  ) {
    final fieldInfo = fieldInfoByFieldId[eventPB.dateFieldId];
    if (fieldInfo == null || !eventPB.hasTimestamp()) {
      return null;
    }

    // timestamp is stored as seconds, but constructor requires milliseconds
    final date = DateTime.fromMillisecondsSinceEpoch(
      eventPB.timestamp.toInt() * 1000,
    );

    final eventData = CalendarDayEvent(
      event: eventPB,
      eventId: eventPB.rowMeta.id,
      dateFieldId: eventPB.dateFieldId,
      date: date,
    );

    return CalendarEventData(
      title: eventPB.title,
      date: date,
      event: eventData,
    );
  }

  void _startListening() {
    _databaseCallbacks = DatabaseCallbacks(
      onDatabaseChanged: (database) {
        if (isClosed) return;
      },
      onFieldsChanged: (fieldInfos) {
        if (isClosed) {
          return;
        }
        fieldInfoByFieldId = {
          for (final fieldInfo in fieldInfos) fieldInfo.field.id: fieldInfo,
        };
      },
      onRowsCreated: (rows) async {
        if (isClosed) {
          return;
        }
        for (final row in rows) {
          if (row.isHiddenInView) {
            add(CalendarEvent.openRowDetail(row.rowMeta));
          } else {
            final result = await _loadEvent(row.rowMeta.id);
            if (result.succeeded && result.event != null && !isClosed) {
              add(CalendarEvent.didReceiveEvent(result.event!));
            }
          }
        }
      },
      onRowsDeleted: (rowIds) {
        if (isClosed) {
          return;
        }
        add(CalendarEvent.didDeleteEvents(rowIds));
      },
      onRowsUpdated: (rowIds, reason) async {
        if (isClosed) {
          return;
        }
        for (final id in rowIds) {
          final result = await _loadEvent(id);
          if (!result.succeeded || isClosed) continue;

          final event = result.event;
          if (calendarEventLoadShouldRemove(
            succeeded: result.succeeded,
            event: event,
          )) {
            add(CalendarEvent.didDeleteEvents([id]));
            continue;
          }

          add(CalendarEvent.didUpdateEvent(event));
        }
      },
      onNumOfRowsChanged: (rows, rowById, reason) {
        reason.maybeWhen(
          updateRowsVisibility: (changeset) async {
            if (isClosed) {
              return;
            }
            for (final id in changeset.invisibleRows) {
              if (_containsEvent(id)) {
                add(CalendarEvent.didDeleteEvents([id]));
              }
            }
            for (final row in changeset.visibleRows) {
              final id = row.rowMeta.id;
              if (!_containsEvent(id)) {
                final result = await _loadEvent(id);
                if (result.succeeded && result.event != null && !isClosed) {
                  add(CalendarEvent.didReceiveEvent(result.event!));
                }
              }
            }
          },
          orElse: () {},
        );
      },
    );

    _layoutSettingCallbacks = DatabaseLayoutSettingCallbacks(
      onLayoutSettingsChanged: _didReceiveLayoutSetting,
    );

    databaseController.addListener(
      onDatabaseChanged: _databaseCallbacks,
      onLayoutSettingsChanged: _layoutSettingCallbacks,
    );
  }

  void _didReceiveLayoutSetting(DatabaseLayoutSettingPB layoutSetting) {
    if (layoutSetting.hasCalendar()) {
      if (isClosed) {
        return;
      }
      add(CalendarEvent.didReceiveCalendarSettings(layoutSetting.calendar));
    }
  }

  bool _containsEvent(String rowId) {
    return state.allEvents.any((element) => element.event?.eventId == rowId);
  }

  Int64 _eventTimestamp(CalendarDayEvent event, DateTime date) {
    final time =
        event.date.hour * 3600 + event.date.minute * 60 + event.date.second;
    return Int64(date.millisecondsSinceEpoch ~/ 1000 + time);
  }
}

class _CalendarEventLoadResult {
  const _CalendarEventLoadResult.success(this.event) : succeeded = true;
  const _CalendarEventLoadResult.failure()
      : event = null,
        succeeded = false;

  final CalendarEventData<CalendarDayEvent>? event;
  final bool succeeded;
}

typedef Events = List<CalendarEventData<CalendarDayEvent>>;

/// Keeps [CalendarState.allEvents] as the only event collection used by the
/// calendar UI. Null wrappers and hidden rows are excluded at every ingress.
Events upsertCalendarEvent(
  Events current,
  CalendarEventData<CalendarDayEvent> eventData,
) {
  final event = eventData.event;
  if (event == null) return current;
  if (event.event.rowMeta.isHiddenInView) {
    return removeCalendarEvents(current, [event.eventId]);
  }
  return [
    ...current.where((item) => item.event?.eventId != event.eventId),
    eventData,
  ];
}

Events removeCalendarEvents(Events current, Iterable<String> rowIds) {
  final ids = rowIds.toSet();
  return current
      .where((item) => item.event != null && !ids.contains(item.event!.eventId))
      .toList();
}

bool calendarEventLoadShouldRemove({
  required bool succeeded,
  required CalendarEventData<CalendarDayEvent>? event,
}) {
  if (!succeeded) return false;
  return event == null ||
      event.event == null ||
      event.event!.event.rowMeta.isHiddenInView;
}

Events calendarEventsFromSnapshot(
  Iterable<CalendarEventData<CalendarDayEvent>> events,
) {
  var result = <CalendarEventData<CalendarDayEvent>>[];
  for (final event in events) {
    result = upsertCalendarEvent(result, event);
  }
  return result;
}

Events applyCalendarEventOverrides(
  Events snapshot,
  Map<String, CalendarEventData<CalendarDayEvent>?> overrides,
) {
  var result = snapshot;
  for (final entry in overrides.entries) {
    result = entry.value == null
        ? removeCalendarEvents(result, [entry.key])
        : upsertCalendarEvent(result, entry.value!);
  }
  return result;
}

@freezed
class CalendarEvent with _$CalendarEvent {
  const factory CalendarEvent.initial() = _InitialCalendar;

  // Called after loading the calendar layout setting from the backend
  const factory CalendarEvent.didReceiveCalendarSettings(
    CalendarLayoutSettingPB settings,
  ) = _ReceiveCalendarSettings;

  // Called after loading all the current evnets
  const factory CalendarEvent.didLoadAllEvents(List<CalendarEventPB> events) =
      _ReceiveCalendarEvents;

  // Called when specific event was updated
  const factory CalendarEvent.didUpdateEvent(
    CalendarEventData<CalendarDayEvent> event,
  ) = _DidUpdateEvent;

  // Called after creating a new event
  const factory CalendarEvent.didCreateEvent(
    CalendarEventData<CalendarDayEvent> event,
  ) = _DidReceiveNewEvent;

  // Called after creating a new event
  const factory CalendarEvent.newEventPopupDisplayed() =
      _NewEventPopupDisplayed;

  // Called when receive a new event
  const factory CalendarEvent.didReceiveEvent(
    CalendarEventData<CalendarDayEvent> event,
  ) = _DidReceiveEvent;

  // Called when deleting events
  const factory CalendarEvent.didDeleteEvents(List<RowId> rowIds) =
      _DidDeleteEvents;

  // Called when creating a new event
  const factory CalendarEvent.createEvent(DateTime date) = _CreateEvent;

  // Called when moving an event
  const factory CalendarEvent.moveEvent(CalendarDayEvent event, DateTime date) =
      _MoveEvent;

  // Called when updating the calendar's layout settings
  const factory CalendarEvent.updateCalendarLayoutSetting(
    CalendarLayoutSettingPB layoutSetting,
  ) = _UpdateCalendarLayoutSetting;

  const factory CalendarEvent.didReceiveDatabaseUpdate(DatabasePB database) =
      _ReceiveDatabaseUpdate;

  const factory CalendarEvent.duplicateEvent(String viewId, String rowId) =
      _DuplicateEvent;

  const factory CalendarEvent.deleteEvent(String viewId, String rowId) =
      _DeleteEvent;

  const factory CalendarEvent.openRowDetail(RowMetaPB row) = _OpenRowDetail;
}

@freezed
class CalendarState with _$CalendarState {
  const factory CalendarState({
    required DatabasePB? database,
    // events by row id
    required Events allEvents,
    required Events initialEvents,
    CalendarEventData<CalendarDayEvent>? editingEvent,
    CalendarEventData<CalendarDayEvent>? newEvent,
    CalendarEventData<CalendarDayEvent>? updateEvent,
    required List<String> deleteEventIds,
    required CalendarLayoutSettingPB? settings,
    required RowMetaPB? openRow,
    required LoadingState loadingState,
    required FlowyError? noneOrError,
  }) = _CalendarState;

  factory CalendarState.initial() => const CalendarState(
        database: null,
        allEvents: [],
        initialEvents: [],
        deleteEventIds: [],
        settings: null,
        openRow: null,
        noneOrError: null,
        loadingState: LoadingState.loading(),
      );
}

@freezed
class CalendarDayEvent with _$CalendarDayEvent {
  const factory CalendarDayEvent({
    required CalendarEventPB event,
    required String dateFieldId,
    required String eventId,
    required DateTime date,
  }) = _CalendarDayEvent;
}
