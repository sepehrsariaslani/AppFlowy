import 'dart:async';

import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/mobile/presentation/base/app_bar/app_bar.dart';
import 'package:appflowy/mobile/presentation/database/mobile_calendar_events_empty.dart';
import 'package:appflowy/plugins/database/calendar/application/calendar_bloc.dart';
import 'package:appflowy/plugins/database/calendar/presentation/calendar_event_card.dart';
import 'package:appflowy/plugins/database/calendar/presentation/calendar_open_mode_settings.dart';
import 'package:appflowy/plugins/database/calendar/presentation/calendar_route_lifecycle.dart';
import 'package:appflowy/plugins/database/calendar/presentation/calendar_row_selection.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:calendar_view/calendar_view.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/widget/spacing.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class MobileCalendarEventsScreen extends StatefulWidget {
  const MobileCalendarEventsScreen({
    super.key,
    required this.calendarBloc,
    required this.date,
    required this.routeLifecycle,
  });

  final CalendarBloc calendarBloc;
  final DateTime date;
  final CalendarRouteLifecycle routeLifecycle;

  static const routeName = '/calendar_events';

  // GoRouter Arguments
  static const calendarBlocKey = 'calendar_bloc';
  static const calendarDateKey = 'date';
  static const calendarRouteLifecycleKey = 'route_lifecycle';

  @override
  State<MobileCalendarEventsScreen> createState() =>
      _MobileCalendarEventsScreenState();
}

class _MobileCalendarEventsScreenState
    extends State<MobileCalendarEventsScreen> {
  late final _selectionController = CalendarRowSelectionController();
  late final _accessBloc = PageAccessLevelBloc(
    view: widget.calendarBloc.databaseController.view,
  )..add(const PageAccessLevelEvent.initial());
  late final _viewListener = ViewListener(viewId: widget.calendarBloc.viewId);
  bool _ownerActive = true;
  bool _creatingEvent = false;
  bool _accessBlocClosed = false;
  Set<String>? _visiblePropertyIds;

  @override
  void initState() {
    super.initState();
    _ownerActive = widget.routeLifecycle.isActive &&
        !widget.calendarBloc.isClosed &&
        !widget.calendarBloc.databaseController.isDisposed;
    _visiblePropertyIds = CalendarViewSettings.fromExtra(
      widget.calendarBloc.databaseController.view.extra,
    ).visiblePropertyIds;
    if (!_ownerActive) {
      _closeAccessBloc();
      return;
    }

    widget.routeLifecycle.addListener(_onOwnerInvalidated);
    _viewListener.start(onViewUpdated: (view) {
      if (!mounted || !_ownerActive || view.id != widget.calendarBloc.viewId) {
        return;
      }
      final nextIds =
          CalendarViewSettings.fromExtra(view.extra).visiblePropertyIds;
      if (_sameIds(_visiblePropertyIds, nextIds)) return;
      setState(() => _visiblePropertyIds = nextIds);
    },);
  }

  @override
  void dispose() {
    widget.routeLifecycle.removeListener(_onOwnerInvalidated);
    unawaited(_viewListener.stop());
    _closeAccessBloc();
    _selectionController.dispose();
    super.dispose();
  }

  bool _sameIds(Set<String>? first, Set<String>? second) {
    if (first == null || second == null) return first == second;
    return first.length == second.length && first.containsAll(second);
  }

  void _onOwnerInvalidated() {
    if (!mounted || !_ownerActive) return;
    setState(() => _ownerActive = false);
    unawaited(_viewListener.stop());
    _closeAccessBloc();
  }

  void _closeAccessBloc() {
    if (_accessBlocClosed) return;
    _accessBlocClosed = true;
    unawaited(_accessBloc.close());
  }

  Future<void> _createEvent() async {
    if (_creatingEvent || !_ownerActive) return;
    setState(() => _creatingEvent = true);
    try {
      final allowed = await widget.calendarBloc.canCreateEvent();
      if (!mounted ||
          !allowed ||
          !_ownerActive ||
          !widget.routeLifecycle.isActive ||
          widget.calendarBloc.isClosed ||
          widget.calendarBloc.databaseController.isDisposed) {
        return;
      }
      widget.calendarBloc.add(CalendarEvent.createEvent(widget.date));
    } finally {
      if (mounted) setState(() => _creatingEvent = false);
    }
  }

  List<CalendarDayEvent> _eventsForDate(DateTime date, Events allEvents) {
    final events = allEvents
        .where(
          (event) => event.event != null && event.date.withoutTime == date,
        )
        .map((event) => event.event)
        .whereType<CalendarDayEvent>()
        .toList()
      ..sort(
        (first, second) => first.event.timestamp.compareTo(
          second.event.timestamp,
        ),
      );
    return events;
  }

  @override
  Widget build(BuildContext context) {
    if (!_ownerActive ||
        !widget.routeLifecycle.isActive ||
        widget.calendarBloc.isClosed ||
        widget.calendarBloc.databaseController.isDisposed) {
      return Scaffold(
        appBar: _appBar(context),
        body: Center(child: Text('databaseFeed.unavailable'.tr())),
      );
    }

    return BlocProvider<PageAccessLevelBloc>.value(
      value: _accessBloc,
      child: CalendarCardPropertyVisibility(
        visiblePropertyIds: _visiblePropertyIds,
        child: CalendarRowSelectionScope(
          controller: _selectionController,
          child: BlocProvider<CalendarBloc>.value(
            value: widget.calendarBloc,
            child: Scaffold(
              floatingActionButton:
                  BlocBuilder<PageAccessLevelBloc, PageAccessLevelState>(
                builder: (context, access) =>
                    BlocBuilder<CalendarBloc, CalendarState>(
                  buildWhen: (previous, current) =>
                      previous.settings != current.settings,
                  builder: (context, calendarState) => FloatingActionButton(
                    key: const Key('add_event_fab'),
                    tooltip: LocaleKeys.calendar_newEventButtonTooltip.tr(),
                    elevation: 6,
                    backgroundColor: Theme.of(context).colorScheme.primary,
                    foregroundColor: Theme.of(context).colorScheme.onPrimary,
                    onPressed: access.isEditable &&
                            !access.isLoadingLockStatus &&
                            calendarState.settings != null &&
                            !_creatingEvent
                        ? _createEvent
                        : null,
                    child: _creatingEvent
                        ? const SizedBox.square(
                            dimension: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Text('+'),
                  ),
                ),
              ),
              appBar: _appBar(context),
              body: Column(
                children: [
                  BlocBuilder<PageAccessLevelBloc, PageAccessLevelState>(
                    builder: (context, access) => CalendarRowSelectionToolbar(
                      controller: _selectionController,
                      canSelectRows:
                          access.isEditable && !access.isLoadingLockStatus,
                    ),
                  ),
                  Expanded(
                    child: BlocBuilder<CalendarBloc, CalendarState>(
                      buildWhen: (previous, current) =>
                          previous.allEvents != current.allEvents,
                      builder: (context, state) {
                        final events = _eventsForDate(
                          widget.date,
                          state.allEvents,
                        );

                        if (events.isEmpty) {
                          return const MobileCalendarEventsEmpty();
                        }

                        return SingleChildScrollView(
                          child: Column(
                            children: [
                              const VSpace(10),
                              ...events.map((event) {
                                return EventCard(
                                  databaseController:
                                      widget.calendarBloc.databaseController,
                                  event: event,
                                  constraints: const BoxConstraints.expand(),
                                  autoEdit: false,
                                  isDraggable: false,
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 3,
                                  ),
                                );
                              }),
                              const VSpace(24),
                            ],
                          ),
                        );
                      },
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  PreferredSizeWidget _appBar(BuildContext context) => FlowyAppBar(
        titleText: DateFormat.yMMMMd(context.locale.toLanguageTag())
            .format(widget.date),
      );
}
