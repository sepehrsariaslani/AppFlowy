import 'package:appflowy/mobile/presentation/base/app_bar/app_bar.dart';
import 'package:appflowy/mobile/presentation/database/mobile_calendar_events_empty.dart';
import 'package:appflowy/plugins/database/application/row/row_cache.dart';
import 'package:appflowy/plugins/database/calendar/application/calendar_bloc.dart';
import 'package:appflowy/plugins/database/calendar/presentation/calendar_event_card.dart';
import 'package:appflowy/plugins/database/calendar/presentation/calendar_row_selection.dart';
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
    required this.rowCache,
    required this.viewId,
    required this.selectionController,
    required this.canSelectRows,
  });

  final CalendarBloc calendarBloc;
  final DateTime date;
  final RowCache rowCache;
  final String viewId;
  final CalendarRowSelectionController selectionController;
  final bool canSelectRows;

  static const routeName = '/calendar_events';

  // GoRouter Arguments
  static const calendarBlocKey = 'calendar_bloc';
  static const calendarDateKey = 'date';
  static const calendarRowCacheKey = 'row_cache';
  static const calendarViewIdKey = 'view_id';
  static const calendarSelectionControllerKey = 'selection_controller';
  static const calendarCanSelectRowsKey = 'can_select_rows';

  @override
  State<MobileCalendarEventsScreen> createState() =>
      _MobileCalendarEventsScreenState();
}

class _MobileCalendarEventsScreenState
    extends State<MobileCalendarEventsScreen> {
  List<CalendarDayEvent> _eventsForDate(
    DateTime date,
    Events allEvents,
  ) {
    final events = allEvents
        .where(
          (event) => event.date.withoutTime == date && event.event != null,
        )
        .map((event) => event.event!)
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
    return Scaffold(
      floatingActionButton: FloatingActionButton(
        key: const Key('add_event_fab'),
        elevation: 6,
        backgroundColor: Theme.of(context).colorScheme.primary,
        foregroundColor: Theme.of(context).colorScheme.onPrimary,
        onPressed: () =>
            widget.calendarBloc.add(CalendarEvent.createEvent(widget.date)),
        child: const Text('+'),
      ),
      appBar: FlowyAppBar(
        titleText: DateFormat.yMMMMd(context.locale.toLanguageTag())
            .format(widget.date),
      ),
      body: CalendarRowSelectionScope(
        controller: widget.selectionController,
        child: BlocProvider<CalendarBloc>.value(
          value: widget.calendarBloc,
          child: Column(
            children: [
              CalendarRowSelectionToolbar(
                controller: widget.selectionController,
                canSelectRows: widget.canSelectRows,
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
    );
  }
}
