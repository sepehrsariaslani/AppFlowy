import 'dart:async';

import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/mobile/presentation/bottom_sheet/bottom_sheet.dart';
import 'package:appflowy/mobile/presentation/presentation.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/calendar/application/calendar_bloc.dart';
import 'package:appflowy/plugins/database/calendar/application/calendar_grid_date.dart';
import 'package:appflowy/plugins/database/calendar/application/calendar_month_memory.dart';
import 'package:appflowy/plugins/database/calendar/application/unschedule_event_bloc.dart';
import 'package:appflowy/plugins/database/calendar/presentation/calendar_event_card.dart';
import 'package:appflowy/plugins/database/calendar/presentation/calendar_open_mode_settings.dart';
import 'package:appflowy/plugins/database/calendar/presentation/calendar_row_selection.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_page.dart';
import 'package:appflowy/plugins/database/grid/presentation/layout/sizes.dart';
import 'package:appflowy/plugins/database/tab_bar/desktop/setting_menu.dart';
import 'package:appflowy/plugins/database/tab_bar/tab_bar_view.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:calendar_view/calendar_view.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flowy_infra/size.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shamsi_date/shamsi_date.dart';
import 'package:universal_platform/universal_platform.dart';

import 'calendar_day.dart';
import 'calendar_route_lifecycle.dart';
import 'calendar_row_navigation.dart';
import 'layout/sizes.dart';
import 'toolbar/calendar_setting_bar.dart';

class CalendarPageTabBarBuilderImpl extends DatabaseTabBarItemBuilder {
  final _toggleExtension = ToggleExtensionNotifier();

  @override
  Widget content(
    BuildContext context,
    ViewPB view,
    DatabaseController controller,
    bool shrinkWrap,
    String? initialRowId,
  ) {
    return CalendarPage(
      key: _makeValueKey(controller),
      view: view,
      databaseController: controller,
      shrinkWrap: shrinkWrap,
    );
  }

  @override
  Widget settingBar(BuildContext context, DatabaseController controller) {
    return CalendarSettingBar(
      key: _makeValueKey(controller),
      databaseController: controller,
      toggleExtension: _toggleExtension,
    );
  }

  @override
  Widget settingBarExtension(
    BuildContext context,
    DatabaseController controller,
  ) {
    return DatabaseViewSettingExtension(
      key: _makeValueKey(controller),
      viewId: controller.viewId,
      databaseController: controller,
      toggleExtension: _toggleExtension,
    );
  }

  @override
  void dispose() {
    _toggleExtension.dispose();
    super.dispose();
  }

  ValueKey _makeValueKey(DatabaseController controller) {
    return ValueKey(controller.viewId);
  }
}

class CalendarPage extends StatefulWidget {
  const CalendarPage({
    super.key,
    required this.view,
    required this.databaseController,
    this.shrinkWrap = false,
  });

  final ViewPB view;
  final DatabaseController databaseController;
  final bool shrinkWrap;

  @override
  State<CalendarPage> createState() => _CalendarPageState();
}

class _CalendarPageState extends State<CalendarPage> {
  final _eventController = EventController<CalendarDayEvent>();
  final _rowSelectionController = CalendarRowSelectionController();
  final _mobileRouteLifecycle = CalendarRouteLifecycle();
  final _monthSession = CalendarMonthSession();
  late final String _monthViewId = widget.view.id;
  late final VoidCallback _onDatabaseControllerDisposed =
      _mobileRouteLifecycle.invalidate;
  late final CalendarBloc _calendarBloc;
  late ViewPB _currentView = widget.view;
  late final ViewListener _viewListener = ViewListener(viewId: widget.view.id);
  StreamSubscription<UserWorkspaceState>? _workspaceSubscription;
  late PageController _calendarPageController;
  late int _currentPageIndex;
  bool? _isPersianCalendar;

  static const _jalaliMonthNames = [
    'فروردین',
    'اردیبهشت',
    'خرداد',
    'تیر',
    'مرداد',
    'شهریور',
    'مهر',
    'آبان',
    'آذر',
    'دی',
    'بهمن',
    'اسفند',
  ];

  // Jalali weekday names are ordered Saturday through Friday. The setting is
  // stored in DateTime order (Sunday=0 through Saturday=6), so rotate this list
  // when rendering the Persian calendar header.
  static const _weekDayNames = [
    'شنبه',
    'یکشنبه',
    'دوشنبه',
    'سه‌شنبه',
    'چهارشنبه',
    'پنجشنبه',
    'جمعه',
  ];

  static const _lastJalaliCalendarPage = (3177 - 1) * 12 + 9;
  static const _lastGregorianCalendarPage = (9998 - 1) * 12 + 11;

  @override
  void initState() {
    super.initState();
    widget.databaseController
        .addOnDisposeListener(_onDatabaseControllerDisposed);
    final workspaceBloc = context.read<UserWorkspaceBloc?>();
    if (workspaceBloc != null) {
      _mobileRouteLifecycle.observeWorkspaceId(
        workspaceBloc.state.currentWorkspace?.workspaceId,
      );
      _observeCalendarMonthScope(workspaceBloc.state);
      _workspaceSubscription = workspaceBloc.stream.listen((state) {
        _mobileRouteLifecycle.observeWorkspaceId(
          state.currentWorkspace?.workspaceId,
        );
        _observeCalendarMonthScope(state);
      });
    }
    _viewListener.start(onViewUpdated: (view) {
      if (!mounted || view.id != _currentView.id ||
          view.extra == _currentView.extra) {
        return;
      }
      setState(() => _currentView = view);
    },);
    _currentPageIndex = _pageIndexForDate(DateTime.now(), isPersian: false);
    _calendarPageController =
        PageController(initialPage: _currentPageIndex, keepPage: widget.shrinkWrap);
    _calendarBloc = CalendarBloc(
      databaseController: widget.databaseController,
    )..add(const CalendarEvent.initial());
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final isPersianCalendar = context.locale.languageCode == 'fa';
    if (_isPersianCalendar == isPersianCalendar) return;

    final visibleMonth = _isPersianCalendar == null
        ? DateTime.now()
        : _monthAtPage(_currentPageIndex, _isPersianCalendar!);
    _isPersianCalendar = isPersianCalendar;
    _currentPageIndex =
        _pageIndexForDate(visibleMonth, isPersian: isPersianCalendar);

    if (_calendarPageController.hasClients) {
      _calendarPageController.jumpToPage(_currentPageIndex);
    } else {
      _calendarPageController.dispose();
      _calendarPageController =
          PageController(initialPage: _currentPageIndex, keepPage: widget.shrinkWrap);
    }
  }

  void _observeCalendarMonthScope(UserWorkspaceState state) {
    final key = !widget.shrinkWrap && _mobileRouteLifecycle.isActive &&
            _monthViewId == widget.view.id && widget.databaseController.viewId == _monthViewId
        ? calendarMonthKey(
            accountId: state.userProfile.id.toString(),
            workspaceId: state.currentWorkspace?.workspaceId,
            viewId: _monthViewId,
          )
        : null;
    if (_monthSession.observe(key) && key != null && _monthSession.canRestore) {
      unawaited(_restoreCalendarMonth(key, _monthSession.revision));
    }
  }

  Future<void> _restoreCalendarMonth(String key, int revision) async {
    try {
      final preferences = await SharedPreferences.getInstance();
      if (!mounted || !_mobileRouteLifecycle.isActive ||
          !_monthSession.matches(key, revision)) {
        return;
      }
      final date = parseCalendarMonthAnchor(preferences.getString(key));
      final isPersian = _isPersianCalendar;
      if (date == null || isPersian == null) return;
      final index = calendarPageForMonthAnchor(
        date,
        isPersian: isPersian,
        lastPage: _lastCalendarPage(isPersian),
      );
      if (index == null || index == _currentPageIndex) return;
      if (_calendarPageController.hasClients &&
          _calendarPageController.position.isScrollingNotifier.value) {
        return;
      }

      setState(() {
        _currentPageIndex = index;
        if (!_calendarPageController.hasClients) {
          _calendarPageController.dispose();
          _calendarPageController = PageController(initialPage: index, keepPage: false);
        }
      });
      if (_calendarPageController.hasClients) {
        _calendarPageController.jumpToPage(index);
      }
    } catch (_) {
      // A broken or inaccessible local preference never blocks the calendar.
    }
  }

  void _calendarMonthChanged(int index, bool isPersian) {
    if (index == _currentPageIndex) return;
    setState(() => _currentPageIndex = index);
    _monthSession.navigate();
    final key = _monthSession.key;
    if (key == null || !_mobileRouteLifecycle.isActive) return;
    final value = formatCalendarMonthAnchor(_monthAtPage(index, isPersian));
    if (value != null) unawaited(_rememberCalendarMonth(key, _monthSession.revision, value));
  }

  Future<void> _rememberCalendarMonth(String key, int revision, String value) async {
    try {
      final preferences = await SharedPreferences.getInstance();
      if (!mounted || !_mobileRouteLifecycle.isActive ||
          !_monthSession.matches(key, revision)) {
        return;
      }
      if (preferences.getString(key) != value) {
        await preferences.setString(key, value);
      }
    } catch (_) {
      // The date remains visible for this visit even if storage is unavailable.
    }
  }

  @override
  void didUpdateWidget(covariant CalendarPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.view.id != widget.view.id ||
        oldWidget.view.extra != widget.view.extra) {
      _currentView = widget.view;
    }
    if (oldWidget.view.id != widget.view.id || widget.shrinkWrap ||
        oldWidget.databaseController != widget.databaseController) {
      _monthSession.detach();
    }
  }

  @override
  void dispose() {
    _monthSession.detach();
    _mobileRouteLifecycle.invalidate();
    widget.databaseController
        .removeOnDisposeListener(_onDatabaseControllerDisposed);
    unawaited(_workspaceSubscription?.cancel() ?? Future<void>.value());
    _calendarPageController.dispose();
    _rowSelectionController.dispose();
    unawaited(_viewListener.stop());
    _calendarBloc.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return CalendarRowSelectionScope(
      controller: _rowSelectionController,
      child: CalendarCardPropertyVisibility(
        visiblePropertyIds: CalendarViewSettings.fromExtra(
          _currentView.extra,
        ).visiblePropertyIds,
        child: CalendarControllerProvider(
          controller: _eventController,
          child: MultiBlocProvider(
            providers: [
              BlocProvider<CalendarBloc>.value(
                value: _calendarBloc,
              ),
              BlocProvider(
                create: (context) => PageAccessLevelBloc(view: widget.view)
                  ..add(
                    PageAccessLevelEvent.initial(),
                  ),
              ),
            ],
            child: MultiBlocListener(
              listeners: [
                BlocListener<CalendarBloc, CalendarState>(
                  listenWhen: (previous, current) =>
                      previous.allEvents != current.allEvents,
                  listener: (_, state) {
                    _rowSelectionController.retainRows(
                      state.allEvents
                          .map((event) => event.event?.eventId)
                          .whereType<String>()
                          .toSet(),
                    );
                    _eventController.removeWhere((_) => true);
                    _eventController.addAll(state.allEvents);
                  },
                ),
                BlocListener<CalendarBloc, CalendarState>(
                  listenWhen: (p, c) => p.openRow != c.openRow,
                  listener: (context, state) {
                    if (state.openRow != null) {
                      unawaited(openCalendarRow(
                        context: context,
                        databaseController: _calendarBloc.databaseController,
                        rowMeta: state.openRow!,
                      ),);
                    }
                  },
                ),
              ],
              child: BlocBuilder<CalendarBloc, CalendarState>(
                builder: (context, state) {
                  return ValueListenableBuilder<bool>(
                    valueListenable: widget.databaseController.isLoading,
                    builder: (_, value, ___) {
                      if (value) {
                        return const Center(
                          child: CircularProgressIndicator.adaptive(),
                        );
                      }

                      final calendar = _buildCalendar(
                        context,
                        _eventController,
                        state.settings,
                      );
                      if (widget.shrinkWrap) return calendar;

                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          CalendarRowSelectionToolbar(
                            controller: _rowSelectionController,
                            canSelectRows: context
                                    .watch<PageAccessLevelBloc?>()
                                    ?.state
                                    .isEditable ==
                                true,
                          ),
                          Expanded(child: calendar),
                        ],
                      );
                    },
                  );
                },
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildCalendar(
    BuildContext context,
    EventController<CalendarDayEvent> eventController,
    CalendarLayoutSettingPB? settings,
  ) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final sidebarPadding =
            context.read<DatabasePluginWidgetBuilderSize>().paddingLeft;
        EdgeInsets padding = UniversalPlatform.isMobile
            ? CalendarSize.contentInsetsMobile
            : CalendarSize.contentInsets +
                const EdgeInsets.symmetric(horizontal: 40);
        final horizontalPadding =
            context.read<DatabasePluginWidgetBuilderSize>().horizontalPadding;
        if (horizontalPadding == 0) {
          padding = padding.copyWith(left: 0, right: 0);
        }
        padding = Directionality.of(context) == TextDirection.rtl
            ? padding.copyWith(right: sidebarPadding + padding.right)
            : padding.copyWith(left: sidebarPadding + padding.left);

        final height = widget.shrinkWrap
            ? 600.0
            : (constraints.maxHeight.isFinite ? constraints.maxHeight : 600.0);
        final isPersianCalendar = _isPersianCalendar ?? false;
        final month = _monthAtPage(_currentPageIndex, isPersianCalendar);
        final firstDayOfWeek = _firstDayOfWeek(settings);
        final showWeekends = settings?.showWeekends ?? true;
        final isRtl = Directionality.of(context) == TextDirection.rtl;
        final visibleColumns = _visibleWeekdayOffsets(
          firstDayOfWeek,
          showWeekends,
          isPersianCalendar: isPersianCalendar,
        );
        return SizedBox(
          height: height,
          child: Padding(
            padding: padding,
            child: Column(
              children: [
                _headerNavigatorBuilder(month, isPersianCalendar),
                const SizedBox(height: 14),
                Row(
                  children: [
                    for (final column in visibleColumns)
                      Expanded(
                        child: Center(
                          child: Padding(
                            padding: CalendarSize.daysOfWeekInsets,
                            child: FlowyText.regular(
                              _weekdayLabel(
                                ((firstDayOfWeek + column) % 7).toInt(),
                                isPersianCalendar: isPersianCalendar,
                                locale: context.locale.toLanguageTag(),
                              ),
                              fontSize: 9,
                              color: Theme.of(context).hintColor,
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 4),
                Expanded(
                  child: AnimatedBuilder(
                    animation: eventController,
                    builder: (context, _) => PageView.builder(
                      controller: _calendarPageController,
                      itemCount: _lastCalendarPage(isPersianCalendar) + 1,
                      onPageChanged: (index) => _calendarMonthChanged(index, isPersianCalendar),
                      itemBuilder: (context, index) => _buildMonth(
                        context,
                        _monthAtPage(index, isPersianCalendar),
                        eventController,
                        firstDayOfWeek: firstDayOfWeek,
                        showWeekends: showWeekends,
                        isRtl: isRtl,
                        isPersianCalendar: isPersianCalendar,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildMonth(
    BuildContext context,
    DateTime month,
    EventController<CalendarDayEvent> eventController, {
    required int firstDayOfWeek,
    required bool showWeekends,
    required bool isRtl,
    required bool isPersianCalendar,
  }) {
    final firstDay = month;
    final firstWeekday = firstDay.weekday % 7;
    final leadingDays = (firstWeekday - firstDayOfWeek + 7) % 7;
    final gridStart = DateTime(
      firstDay.year,
      firstDay.month,
      firstDay.day - leadingDays,
    );
    final visibleColumns = _visibleWeekdayOffsets(
      firstDayOfWeek,
      showWeekends,
      isPersianCalendar: isPersianCalendar,
    );
    final jalaliMonth = isPersianCalendar ? Jalali.fromDateTime(month) : null;

    return Column(
      children: List.generate(6, (row) {
        return Expanded(
          child: Row(
            children: List.generate(visibleColumns.length, (visibleColumn) {
              final column = visibleColumns[visibleColumn];
              final cellIndex = row * 7 + column;
              final date = calendarGridCellDate(gridStart, cellIndex.toInt());
              final dateOnly = DateTime(date.year, date.month, date.day);
              final events = eventController.getEventsOnDay(dateOnly);
              final jalaliDate =
                  isPersianCalendar ? Jalali.fromDateTime(date) : null;
              final isInMonth = isPersianCalendar
                  ? jalaliDate!.year == jalaliMonth!.year &&
                      jalaliDate.month == jalaliMonth.month
                  : date.year == month.year && date.month == month.month;

              return Expanded(
                child: _calendarDayBuilder(
                  context,
                  dateOnly,
                  events,
                  _isSameDay(dateOnly, DateTime.now()),
                  isInMonth,
                  _cellPosition(
                    row,
                    visibleColumn,
                    visibleColumns.length,
                    isRtl: isRtl,
                  ),
                ),
              );
            }),
          ),
        );
      }),
    );
  }

  CellPosition _cellPosition(
    int row,
    int column,
    int columnCount, {
    required bool isRtl,
  }) {
    final isRightEdge = isRtl ? column == 0 : column == columnCount - 1;
    final isLeftEdge = isRtl ? column == columnCount - 1 : column == 0;
    if (row == 0) {
      if (isRightEdge) return CellPosition.topRight;
      if (isLeftEdge) return CellPosition.topLeft;
      return CellPosition.top;
    }
    if (row == 5) {
      if (isRightEdge) return CellPosition.bottomRight;
      if (isLeftEdge) return CellPosition.bottomLeft;
      return CellPosition.bottom;
    }
    if (isRightEdge) return CellPosition.right;
    if (isLeftEdge) return CellPosition.left;
    return CellPosition.middle;
  }

  int _firstDayOfWeek(CalendarLayoutSettingPB? settings) {
    final configured = settings?.firstDayOfWeek ?? 0;
    // DateTime weekday indexes are Sunday=0 through Saturday=6.
    return configured >= 0 && configured <= 6
        ? configured
        : 0;
  }

  List<int> _visibleWeekdayOffsets(
    int firstDayOfWeek,
    bool showWeekends, {
    required bool isPersianCalendar,
  }) {
    return List.generate(7, (index) => index).where((column) {
      if (showWeekends) return true;
      final weekday = (firstDayOfWeek + column) % 7;
      final isWeekend = isPersianCalendar
          ? weekday == DateTime.friday % 7 ||
              weekday == DateTime.saturday % 7
          : weekday == DateTime.saturday % 7 ||
              weekday == DateTime.sunday % 7;
      return !isWeekend;
    }).toList();
  }

  bool _isSameDay(DateTime first, DateTime second) =>
      first.year == second.year &&
      first.month == second.month &&
      first.day == second.day;

  int _pageIndexForDate(DateTime date, {required bool isPersian}) {
    final year = isPersian ? Jalali.fromDateTime(date).year : date.year;
    final month = isPersian ? Jalali.fromDateTime(date).month : date.month;
    return (year - 1) * 12 + month - 1;
  }

  DateTime _monthAtPage(int page, bool isPersian) {
    final year = page ~/ 12 + 1;
    final month = page % 12 + 1;
    return isPersian
        ? Jalali(year, month).toDateTime()
        : DateTime(year, month);
  }

  int _lastCalendarPage(bool isPersian) =>
      isPersian ? _lastJalaliCalendarPage : _lastGregorianCalendarPage;

  void _goToMonth(int year, int month, {required bool isPersian}) {
    final page = (year - 1) * 12 + month - 1;
    if (page < 0 || page > _lastCalendarPage(isPersian)) return;
    _calendarPageController.animateToPage(
      page,
      duration: const Duration(milliseconds: 180),
      curve: Curves.easeOut,
    );
  }

  String _weekdayLabel(
    int weekday, {
    required bool isPersianCalendar,
    required String locale,
  }) {
    if (isPersianCalendar) return _weekDayNames[(weekday + 1) % 7];
    return DateFormat.E(locale).format(DateTime(2023, 1, 1 + weekday));
  }

  Future<void> _showJalaliMonthPicker(DateTime currentMonth) async {
    final jalaliMonth = Jalali.fromDateTime(currentMonth);
    var selectedYear = jalaliMonth.year;
    var selectedMonth = jalaliMonth.month;
    final firstYear = (selectedYear - 100).clamp(1, 3177 - 200).toInt();
    final result = await showDialog<Jalali>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: Text('calendar.quickJumpTitle'.tr()),
          content: Row(
            children: [
              Expanded(
                child: DropdownButtonFormField<int>(
                  value: selectedMonth,
                  decoration: InputDecoration(
                    labelText: 'calendar.quickJumpMonthLabel'.tr(),
                  ),
                  items: List.generate(
                    12,
                    (index) => DropdownMenuItem(
                      value: index + 1,
                      child: Text(_jalaliMonthNames[index]),
                    ),
                  ),
                  onChanged: (value) {
                    if (value != null) {
                      setDialogState(() => selectedMonth = value);
                    }
                  },
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: DropdownButtonFormField<int>(
                  value: selectedYear,
                  decoration: InputDecoration(
                    labelText: 'calendar.quickJumpYearLabel'.tr(),
                  ),
                  items: List.generate(201, (index) => firstYear + index)
                      .map(
                        (year) => DropdownMenuItem(
                          value: year,
                          child: Text(_persianDigits(year.toString())),
                        ),
                      )
                      .toList(),
                  onChanged: (value) {
                    if (value != null) {
                      setDialogState(() => selectedYear = value);
                    }
                  },
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: Text(LocaleKeys.button_cancel.tr()),
            ),
            FilledButton(
              onPressed: () => Navigator.of(context).pop(
                Jalali(selectedYear, selectedMonth),
              ),
              child: Text('calendar.quickJumpAction'.tr()),
            ),
          ],
        ),
      ),
    );
    if (result != null) {
      _goToMonth(result.year, result.month, isPersian: true);
    }
  }

  Future<void> _showGregorianMonthPicker(DateTime currentMonth) async {
    var selectedYear = currentMonth.year;
    var selectedMonth = currentMonth.month;
    final firstYear = (selectedYear - 100).clamp(1, 9998 - 200).toInt();
    final locale = context.locale.toLanguageTag();
    final result = await showDialog<DateTime>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: Text('calendar.quickJumpTitle'.tr()),
          content: Row(
            children: [
              Expanded(
                child: DropdownButtonFormField<int>(
                  value: selectedMonth,
                  decoration: InputDecoration(
                    labelText: 'calendar.quickJumpMonthLabel'.tr(),
                  ),
                  items: List.generate(
                    12,
                    (index) => DropdownMenuItem(
                      value: index + 1,
                      child: Text(DateFormat.MMMM(locale)
                          .format(DateTime(2023, index + 1)),),
                    ),
                  ),
                  onChanged: (value) {
                    if (value != null) {
                      setDialogState(() => selectedMonth = value);
                    }
                  },
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: DropdownButtonFormField<int>(
                  value: selectedYear,
                  decoration: InputDecoration(
                    labelText: 'calendar.quickJumpYearLabel'.tr(),
                  ),
                  items: List.generate(201, (index) => firstYear + index)
                      .map(
                        (year) => DropdownMenuItem(
                          value: year,
                          child: Text(year.toString()),
                        ),
                      )
                      .toList(),
                  onChanged: (value) {
                    if (value != null) {
                      setDialogState(() => selectedYear = value);
                    }
                  },
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: Text(LocaleKeys.button_cancel.tr()),
            ),
            FilledButton(
              onPressed: () => Navigator.of(context).pop(
                DateTime(selectedYear, selectedMonth),
              ),
              child: Text('calendar.quickJumpAction'.tr()),
            ),
          ],
        ),
      ),
    );
    if (result != null) {
      _goToMonth(result.year, result.month, isPersian: false);
    }
  }

  Widget _headerNavigatorBuilder(DateTime currentMonth, bool isPersian) {
    final isRtl = Directionality.of(context) == TextDirection.rtl;
    final currentJalali =
        isPersian ? Jalali.fromDateTime(currentMonth) : null;
    final monthLabel = currentJalali == null
        ? DateFormat.yMMMM(context.locale.toLanguageTag()).format(currentMonth)
        : '${_jalaliMonthNames[currentJalali.month - 1]} '
            '${_persianDigits(currentJalali.year.toString())}';
    return SizedBox(
      height: 24,
      child: Row(
        children: [
          GestureDetector(
            onTap: UniversalPlatform.isMobile
                ? () => isPersian
                    ? _showJalaliMonthPicker(currentMonth)
                    : _showGregorianMonthPicker(currentMonth)
                : null,
            child: Row(
              children: [
                FlowyText.medium(monthLabel),
                if (UniversalPlatform.isMobile) ...[
                  const HSpace(6),
                  const FlowySvg(FlowySvgs.arrow_down_s),
                ],
              ],
            ),
          ),
          const Spacer(),
          FlowyIconButton(
            width: CalendarSize.navigatorButtonWidth,
            height: CalendarSize.navigatorButtonHeight,
            icon: FlowySvg(
              isRtl ? FlowySvgs.arrow_right_s : FlowySvgs.arrow_left_s,
            ),
            tooltipText: LocaleKeys.calendar_navigation_previousMonth.tr(),
            hoverColor: AFThemeExtension.of(context).lightGreyHover,
            onPressed: () => _calendarPageController.previousPage(
              duration: const Duration(milliseconds: 180),
              curve: Curves.easeOut,
            ),
          ),
          FlowyTextButton(
            LocaleKeys.calendar_navigation_today.tr(),
            fillColor: Colors.transparent,
            fontWeight: FontWeight.w400,
            fontSize: 10,
            fontColor: AFThemeExtension.of(context).textColor,
            tooltip: LocaleKeys.calendar_navigation_jumpToday.tr(),
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
            hoverColor: AFThemeExtension.of(context).lightGreyHover,
            onPressed: () {
              final now = DateTime.now();
              if (isPersian) {
                final today = Jalali.fromDateTime(now);
                _goToMonth(today.year, today.month, isPersian: true);
              } else {
                _goToMonth(now.year, now.month, isPersian: false);
              }
            },
          ),
          FlowyIconButton(
            width: CalendarSize.navigatorButtonWidth,
            height: CalendarSize.navigatorButtonHeight,
            icon: FlowySvg(
              isRtl ? FlowySvgs.arrow_left_s : FlowySvgs.arrow_right_s,
            ),
            tooltipText: LocaleKeys.calendar_navigation_nextMonth.tr(),
            hoverColor: AFThemeExtension.of(context).lightGreyHover,
            onPressed: () => _calendarPageController.nextPage(
              duration: const Duration(milliseconds: 180),
              curve: Curves.easeOut,
            ),
          ),
          const HSpace(6.0),
          UnscheduledEventsButton(
            databaseController: widget.databaseController,
          ),
        ],
      ),
    );
  }

  Widget _calendarDayBuilder(
    BuildContext context,
    DateTime date,
    List<CalendarEventData<CalendarDayEvent>> calenderEvents,
    bool isToday,
    bool isInMonth,
    CellPosition position,
  ) {
    // Sort the events by timestamp. Because the database view is not
    // reserving the order of the events. Reserving the order of the rows/events
    // is implemnted in the develop branch(WIP). Will be replaced with that.
    final events = calenderEvents
        .map((value) => value.event)
        .whereType<CalendarDayEvent>()
        .toList()
      ..sort((a, b) => a.event.timestamp.compareTo(b.event.timestamp));
    final isEditable =
        context.watch<PageAccessLevelBloc?>()?.state.isEditable ?? false;
    return IgnorePointer(
      ignoring: !isEditable,
      child: CalendarDayCard(
        viewId: widget.view.id,
        isToday: isToday,
        isInMonth: isInMonth,
        events: events,
        date: date,
        rowCache: _calendarBloc.rowCache,
        routeLifecycle: _mobileRouteLifecycle,
        onCreateEvent: (date) =>
            _calendarBloc.add(CalendarEvent.createEvent(date)),
        position: position,
      ),
    );
  }
}

String _persianDigits(String value) {
  const digits = '۰۱۲۳۴۵۶۷۸۹';
  return value.replaceAllMapped(RegExp(r'[0-9]'), (match) {
    return digits[int.parse(match.group(0)!)];
  });
}

class UnscheduledEventsButton extends StatefulWidget {
  const UnscheduledEventsButton({super.key, required this.databaseController});

  final DatabaseController databaseController;

  @override
  State<UnscheduledEventsButton> createState() =>
      _UnscheduledEventsButtonState();
}

class _UnscheduledEventsButtonState extends State<UnscheduledEventsButton> {
  final PopoverController _popoverController = PopoverController();

  @override
  Widget build(BuildContext context) {
    return BlocProvider<UnscheduleEventsBloc>(
      create: (_) =>
          UnscheduleEventsBloc(databaseController: widget.databaseController)
            ..add(const UnscheduleEventsEvent.initial()),
      child: BlocBuilder<UnscheduleEventsBloc, UnscheduleEventsState>(
        builder: (context, state) {
          return AppFlowyPopover(
            direction: PopoverDirection.bottomWithCenterAligned,
            triggerActions: PopoverTriggerFlags.none,
            controller: _popoverController,
            offset: const Offset(0, 8),
            constraints: const BoxConstraints(maxWidth: 282, maxHeight: 600),
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(
                shape: RoundedRectangleBorder(
                  side: BorderSide(color: Theme.of(context).dividerColor),
                  borderRadius: Corners.s6Border,
                ),
                side: BorderSide(color: Theme.of(context).dividerColor),
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              ),
              onPressed: () {
                if (state.unscheduleEvents.isNotEmpty) {
                  if (UniversalPlatform.isMobile) {
                    _showUnscheduledEventsMobile(state.unscheduleEvents);
                  } else {
                    _popoverController.show();
                  }
                }
              },
              child: FlowyTooltip(
                message: LocaleKeys.calendar_settings_noDateHint.plural(
                  state.unscheduleEvents.length,
                  namedArgs: {'count': '${state.unscheduleEvents.length}'},
                ),
                child: FlowyText.regular(
                  "${LocaleKeys.calendar_settings_noDateTitle.tr()} (${state.unscheduleEvents.length})",
                  fontSize: 10,
                ),
              ),
            ),
            popupBuilder: (_) => MultiBlocProvider(
              providers: [
                BlocProvider.value(
                  value: context.read<CalendarBloc>(),
                ),
                BlocProvider.value(
                  value: context.read<UserWorkspaceBloc>(),
                ),
              ],
              child: UnscheduleEventsList(
                unscheduleEvents: state.unscheduleEvents,
                onOpenRow: (row) => openCalendarRow(
                  context: context,
                  databaseController: widget.databaseController,
                  rowMeta: row,
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  void _showUnscheduledEventsMobile(List<CalendarEventPB> events) =>
      showMobileBottomSheet(
        context,
        builder: (_) {
          return Column(
            children: [
              FlowyText(
                LocaleKeys.calendar_settings_unscheduledEventsTitle.tr(),
              ),
              UnscheduleEventsList(
                unscheduleEvents: events,
                onOpenRow: (row) => openCalendarRow(
                  context: context,
                  databaseController: widget.databaseController,
                  rowMeta: row,
                ),
              ),
            ],
          );
        },
      );
}

class UnscheduleEventsList extends StatelessWidget {
  const UnscheduleEventsList({
    super.key,
    required this.unscheduleEvents,
    required this.onOpenRow,
  });

  final List<CalendarEventPB> unscheduleEvents;
  final Future<void> Function(RowMetaPB row) onOpenRow;

  @override
  Widget build(BuildContext context) {
    final cells = [
      if (!UniversalPlatform.isMobile)
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
          child: FlowyText(
            LocaleKeys.calendar_settings_clickToAdd.tr(),
            fontSize: 10,
            color: Theme.of(context).hintColor,
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ...unscheduleEvents.map(
        (event) => UnscheduledEventCell(
          event: event,
          onPressed: () {
            unawaited(onOpenRow(event.rowMeta));
            if (UniversalPlatform.isMobile) {
              context.pop();
            } else {
              PopoverContainer.of(context).close();
            }
          },
        ),
      ),
    ];

    final child = ListView.separated(
      itemBuilder: (context, index) => cells[index],
      itemCount: cells.length,
      separatorBuilder: (context, index) =>
          VSpace(GridSize.typeOptionSeparatorHeight),
      shrinkWrap: true,
    );

    if (UniversalPlatform.isMobile) {
      return Flexible(child: child);
    }

    return child;
  }
}

class UnscheduledEventCell extends StatelessWidget {
  const UnscheduledEventCell({
    super.key,
    required this.event,
    required this.onPressed,
  });

  final CalendarEventPB event;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return UniversalPlatform.isMobile
        ? MobileUnscheduledEventTile(event: event, onPressed: onPressed)
        : DesktopUnscheduledEventTile(event: event, onPressed: onPressed);
  }
}

class DesktopUnscheduledEventTile extends StatelessWidget {
  const DesktopUnscheduledEventTile({
    super.key,
    required this.event,
    required this.onPressed,
  });

  final CalendarEventPB event;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 26,
      child: FlowyButton(
        margin: const EdgeInsets.symmetric(horizontal: 8.0, vertical: 4.0),
        text: FlowyText(
          event.title.isEmpty
              ? LocaleKeys.calendar_defaultNewCalendarTitle.tr()
              : event.title,
          fontSize: 11,
        ),
        onTap: onPressed,
      ),
    );
  }
}

class MobileUnscheduledEventTile extends StatelessWidget {
  const MobileUnscheduledEventTile({
    super.key,
    required this.event,
    required this.onPressed,
  });

  final CalendarEventPB event;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return MobileSettingItem(
      name: event.title.isEmpty
          ? LocaleKeys.calendar_defaultNewCalendarTitle.tr()
          : event.title,
      onTap: onPressed,
    );
  }
}
