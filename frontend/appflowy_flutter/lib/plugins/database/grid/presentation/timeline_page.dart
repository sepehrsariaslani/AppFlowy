import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;

import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/row/row_cache.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/domain/date_cell_service.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/calendar/presentation/calendar_open_mode_settings.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_row_selection.dart';
import 'package:appflowy/plugins/database/grid/presentation/timeline_dependency_list.dart';
import 'package:appflowy/plugins/database/grid/presentation/timeline_display_window.dart';
import 'package:appflowy/plugins/database/grid/presentation/timeline_geometry.dart';
import 'package:appflowy/plugins/database/grid/presentation/timeline_calendar.dart';
import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_task_dependencies.dart';
import 'package:appflowy/plugins/database/application/row/task_dependency_graph.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_tree.dart';
import 'package:appflowy/plugins/database/application/row/task_dependency_service.dart';
import 'package:appflowy/plugins/database/widgets/card/card.dart';
import 'package:appflowy/plugins/database/widgets/cell/card_cell_builder.dart';
import 'package:appflowy/plugins/database/widgets/cell_editor/extension.dart';
import 'package:appflowy/plugins/database/widgets/cell/card_cell_style_maps/desktop_board_card_cell_style.dart';
import 'package:appflowy/plugins/database/widgets/row/row_detail.dart';
import 'package:appflowy/plugins/database_document/database_document_plugin.dart';
import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/mobile/presentation/database/card/card_detail/mobile_card_detail_screen.dart';
import 'package:appflowy/shared/flowy_error_page.dart';
import 'package:appflowy/shared/date/localized_date_picker.dart';
import 'package:appflowy/plugins/database/widgets/setting/project_database_settings.dart';
import 'package:appflowy/startup/plugin/plugin.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/user/application/reminder/reminder_bloc.dart';
import 'package:appflowy/workspace/presentation/widgets/date_picker/widgets/reminder_selector.dart';
import 'package:appflowy/workspace/application/action_navigation/action_navigation_bloc.dart';
import 'package:appflowy/workspace/application/action_navigation/navigation_action.dart';
import 'package:appflowy/workspace/application/tabs/tabs_bloc.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy/util/int64_extension.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:collection/collection.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flowy_infra_ui/style_widget/hover.dart';
import 'package:flutter/material.dart' hide Card;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:shamsi_date/shamsi_date.dart';
import 'package:universal_platform/universal_platform.dart';

class TimelinePage extends StatefulWidget {
  const TimelinePage({
    super.key,
    required this.view,
    required this.databaseController,
    this.initialRowId,
    this.shrinkWrap = false,
  });

  final ViewPB view;
  final DatabaseController databaseController;
  final String? initialRowId;
  final bool shrinkWrap;

  @override
  State<TimelinePage> createState() => _TimelinePageState();
}

class _TimelinePageState extends State<TimelinePage> {
  // Primary-only rows stay compact; additional visible card properties
  // reserve vertical space without losing alignment with the task table.
  double get _laneHeight {
    final ids = _settings.visiblePropertyIds;
    final count = ids == null ? 0 : widget.databaseController.fieldController.fieldInfos
        .where((field) => !field.isPrimary && ids.contains(field.id)).length;
    return 40.0 + count * 26.0;
  }
  static const _tableWidth = 248.0;
  static const _headerHeight = 52.0;

  late final GridBloc _gridBloc = GridBloc(
    view: widget.view,
    databaseController: widget.databaseController,
    shrinkWrapped: widget.shrinkWrap,
  )..add(const GridEvent.initial());
  late TimelineViewSettings _settings;
  late DatabasePageOpenMode _openMode;
  late ViewPB _currentView = widget.view;
  late final ViewListener _viewListener = ViewListener(viewId: widget.view.id);
  late DateTime _rangeStart;
  bool? _persianLocale;
  final ScrollController _chartScrollController = ScrollController();
  final ScrollController _headerScrollController = ScrollController();
  final ScrollController _verticalScrollController = ScrollController();
  bool _showTaskTable = true;
  bool _savingTableVisibility = false;
  bool _savingLayout = false;
  bool _savingScale = false;
  final _dateReadErrors = <String>{};
  bool _creatingRow = false;
  double? _creationAnchor, _creationCursor;
  bool _calendarBusy = false;
  bool _dateJumpBusy = false;
  int _dateJumpGeneration = 0;
  String? _sourceTitle;
  bool _searchVisible = false;
  String _searchQuery = '';
  int _searchGeneration = 0;
  bool _searchLoading = false;
  TimelineDisplayLimit _displayLimit = TimelineDisplayLimit.all;
  ({String account, String workspace, String view})? _displayScope;
  bool _displayReview = false;

  bool get _displayLimitBusy =>
      _rowSelectionController.isSelecting || _savingDependency ||
      _activeDateDrag != null || _creationAnchor != null || _creatingRow;
  final _rowTitles = <String, String>{};

  bool _protectsTitle(FieldInfo field) =>
      field.fieldType == FieldType.RichText &&
      widget.databaseController.shouldProtectRichTextField(field.id);

  void _onComputedFieldsChanged() {
    if (!mounted) return;
    _searchGeneration++;
    _rowTitles.clear();
    _searchLoading = false;
    setState(() {});
    if (_searchQuery.isNotEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) unawaited(_loadTitles(_gridBloc.state));
      });
    }
  }

  bool _didPositionInitialDate = false;
  final GridRowSelectionController _rowSelectionController =
      GridRowSelectionController();
  final PopoverController _propertySettingsController = PopoverController();
  final Map<String, _TimelineDateRange?> _dateByRowId = {};
  final Set<String> _loadingRows = {};
  bool _didOpenInitialRow = false;
  int _dateLoadGeneration = 0;
  DatabaseCallbacks? _databaseCallbacks;
  _TimelineDateDrag? _activeDateDrag;
  TaskDependencyGraph? _dependencies;
  SubItemTree _subItems = SubItemTree.empty();
  final Set<String> _collapsedTasks = {};
  Map<String, SubItemEntry> _hierarchy = {};
  final _categories = <String, Map<String, _TimelineCategory>>{};
  final _collapsedGroups = <String>{};
  int _categoryGeneration = 0;
  bool _categoryLoading = false;
  bool _savingDependency = false;

  bool get _usesPersianCalendar => _persianLocale ?? false;

  bool _canLink(String source, String target) =>
      !_displayReview && !_savingDependency && _dependencies?.enabled == true &&
      _dependencies!.canAdd(target, source) &&
      _gridBloc.state.rowInfos.any((r) => r.rowId == source) &&
      _gridBloc.state.rowInfos.any((r) => r.rowId == target);

  Future<void> _linkTasks(String source, String target) async {
    if (!mounted || !_canLink(source, target)) return;
    final viewId = widget.view.id;
    setState(() => _savingDependency = true);
    try {
      final graph = await TaskDependencyService.change(viewId: viewId,
        task: target, prerequisite: source, add: true,
        stillValid: () => mounted && widget.view.id == viewId && !_gridBloc.isClosed,);
      if (mounted && widget.view.id == viewId) setState(() => _dependencies = graph);
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(
          content: Text('databaseTimeline.dependencySaveFailed'.tr()),),);
      }
    } finally { if (mounted) setState(() => _savingDependency = false); }
  }

  void _readDependencies(String extra) {
    try {
      final value = extra.isEmpty ? <String, dynamic>{} : jsonDecode(extra);
      _subItems = value is Map ? SubItemTree.read(value) : SubItemTree.empty();
    } catch (_) { _subItems = SubItemTree.empty(); }
    try {
      _dependencies = TaskDependencyService.decode(extra);
    } catch (_) {
      _dependencies = null;
    }
  }

  double get _dayWidth => TimelineCalendar.dayWidth(_settings.scale);
  bool get _hourly => TimelineCalendar.hourly(_settings.scale);

  String _scaleLabel(TimelineScale scale) => switch (scale) {
    TimelineScale.hours => 'databaseTimeline.scale_hours'.tr(),
    TimelineScale.day => 'databaseTimeline.scale_day'.tr(),
    TimelineScale.week => 'databaseTimeline.scale_week'.tr(),
    TimelineScale.biWeek => 'databaseTimeline.scale_biWeek'.tr(),
    TimelineScale.month => 'databaseTimeline.scale_month'.tr(),
    TimelineScale.quarter => 'databaseTimeline.scale_quarter'.tr(),
    TimelineScale.year => 'databaseTimeline.scale_year'.tr(),
    TimelineScale.fiveYears => 'databaseTimeline.scale_fiveYears'.tr(),
  };

  double _xForDate(DateTime date, {bool timed = false}) {
    return TimelineCalendar.dayOffset(_rangeStart, date, timed: timed) * _dayWidth;
  }

  double _scrollForDate(DateTime date, double viewport, double maximum) =>
      (_xForDate(date, timed: _hourly) - viewport / 2).clamp(0.0, maximum).toDouble();

  void _syncHeaderScroll() {
    if (!_chartScrollController.hasClients || !_headerScrollController.hasClients) return;
    final position = _headerScrollController.position;
    if (!position.hasContentDimensions || !_chartScrollController.position.hasContentDimensions) return;
    final offset = _chartScrollController.offset.clamp(
      position.minScrollExtent, position.maxScrollExtent,
    ).toDouble();
    if ((position.pixels - offset).abs() > .1) {
      _headerScrollController.jumpTo(offset);
    }
  }

  void _goToDate(DateTime date) {
    if (!mounted || _activeDateDrag != null) return;
    final generation = ++_dateJumpGeneration;
    final scale = _settings.scale;
    final withinWindow = _geometry.containsDay(date);
    final targetStart = withinWindow ? _rangeStart : _startForScale(date, scale);

    if (!withinWindow) {
      setState(() => _rangeStart = targetStart);
    }

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || generation != _dateJumpGeneration ||
          scale != _settings.scale || targetStart != _rangeStart ||
          !_chartScrollController.hasClients) {
        return;
      }
      final position = _chartScrollController.position;
      if (!position.hasContentDimensions) return;
      final target = _scrollForDate(
        date,
        position.viewportDimension,
        position.maxScrollExtent,
      );
      if (withinWindow && !MediaQuery.disableAnimationsOf(context)) {
        unawaited(_chartScrollController.animateTo(
          target,
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOutCubic,
        ),);
      } else {
        _chartScrollController.jumpTo(target);
        _syncHeaderScroll();
      }
    });
    WidgetsBinding.instance.ensureVisualUpdate();
  }
  TimelineGeometry get _geometry => TimelineGeometry(
    start: _rangeStart, dayCount: _visibleDays, dayWidth: _dayWidth,
  );

  DateTime get _rangeEndExclusive => _endExclusiveFor(_rangeStart);
  int get _visibleDays => _calendarDaysBetween(_rangeStart, _rangeEndExclusive);

  @override
  void initState() {
    super.initState();
    _chartScrollController.addListener(_syncHeaderScroll);
    _settings = TimelineViewSettings.fromExtra(widget.view.extra);
    _showTaskTable = _settings.showTable;
    _rangeStart = DateTime.now();
    _readDependencies(widget.view.extra);
    _openMode = _readOpenMode(widget.view.extra);
    _viewListener.start(onViewUpdated: (view) {
      if (!mounted || view.id != _currentView.id ||
          view.extra == _currentView.extra) {
        return;
      }
      setState(() {
        _currentView = view;
        _readDependencies(view.extra);
        final newSettings = TimelineViewSettings.fromExtra(view.extra);
        if (newSettings.scale != _settings.scale) {
          _rangeStart = _startForScale(_rangeStart, newSettings.scale);
        }
        if (newSettings.groupFieldId != _settings.groupFieldId || newSettings.colorFieldId != _settings.colorFieldId) _invalidateCategories();
        if (newSettings.dateFieldId != _settings.dateFieldId || newSettings.endDateFieldId != _settings.endDateFieldId) {
          _dateLoadGeneration++;
          _dateByRowId.clear(); _dateReadErrors.clear(); _loadingRows.clear();
          WidgetsBinding.instance.addPostFrameCallback((_) { if (mounted) _loadVisibleDates(_gridBloc.state); });
        }
        if (newSettings.showTable != _settings.showTable) {
          _showTaskTable = newSettings.showTable;
        }
        _settings = newSettings;
        _openMode = _readOpenMode(view.extra);
      });
    },);
    unawaited(_loadSourceTitle());
    _databaseCallbacks = DatabaseCallbacks(
      onRowsUpdated: (rowIds, _) {
        _invalidateCategories();
        _searchGeneration++; _rowTitles.clear(); _searchLoading = false;
        if (_searchQuery.isNotEmpty) WidgetsBinding.instance.addPostFrameCallback((_) { if (mounted) unawaited(_loadTitles(_gridBloc.state)); });
        final fieldId = _effectiveDateFieldId(_gridBloc.state.fields);
        final endFieldId = _effectiveEndDateFieldId(_gridBloc.state.fields);
        if (fieldId == null && endFieldId == null) return;
        _dateLoadGeneration++;
        _dateByRowId.clear(); _dateReadErrors.clear();
        _loadingRows.clear();
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) _loadVisibleDates(_gridBloc.state);
        });
      },
      onRowsDeleted: (rowIds) {
        if (!mounted) return;
        setState(() {
          for (final rowId in rowIds) {
            _dateByRowId.remove(rowId); _dateReadErrors.remove(rowId);
            _loadingRows.remove(rowId);
          }
        });
      },
    );
    widget.databaseController
        .addListener(onDatabaseChanged: _databaseCallbacks);
    widget.databaseController.computedFieldsRevision
        .addListener(_onComputedFieldsChanged);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final isPersian = context.locale.languageCode == 'fa';
    final previous = _persianLocale;
    _persianLocale = isPersian;
    if (previous == null) {
      _rangeStart = _startForScale(DateTime.now(), _settings.scale);
    } else if (previous != isPersian) {
      _rangeStart = _startForScale(_rangeStart, _settings.scale);
    }
  }

  @override
  void didUpdateWidget(covariant TimelinePage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.view.id != widget.view.id ||
        oldWidget.databaseController != widget.databaseController ||
        oldWidget.shrinkWrap != widget.shrinkWrap) {
      _displayScope = null;
      _displayLimit = TimelineDisplayLimit.all;
      _displayReview = false;
    }
    if (oldWidget.view.id != widget.view.id ||
        oldWidget.view.extra != widget.view.extra) {
      _currentView = widget.view;
      _readDependencies(widget.view.extra);
      final newSettings = TimelineViewSettings.fromExtra(widget.view.extra);
      if (newSettings.scale != _settings.scale) {
        _rangeStart = _startForScale(_rangeStart, newSettings.scale);
      }
      if (newSettings.groupFieldId != _settings.groupFieldId || newSettings.colorFieldId != _settings.colorFieldId) _invalidateCategories();
      if (newSettings.dateFieldId != _settings.dateFieldId || newSettings.endDateFieldId != _settings.endDateFieldId) {
        _dateLoadGeneration++; _dateByRowId.clear(); _dateReadErrors.clear(); _loadingRows.clear();
        WidgetsBinding.instance.addPostFrameCallback((_) { if (mounted) _loadVisibleDates(_gridBloc.state); });
      }
      if (newSettings.showTable != _settings.showTable || oldWidget.view.id != widget.view.id) {
        _showTaskTable = newSettings.showTable;
      }
      _settings = newSettings;
      _openMode = _readOpenMode(widget.view.extra);
    }
  }

  @override
  void dispose() {
    widget.databaseController.computedFieldsRevision
        .removeListener(_onComputedFieldsChanged);
    widget.databaseController.removeListener(
      onDatabaseChanged: _databaseCallbacks,
    );
    unawaited(_viewListener.stop());
    _chartScrollController.removeListener(_syncHeaderScroll);
    _chartScrollController.dispose();
    _headerScrollController.dispose();
    _verticalScrollController.dispose();
    _rowSelectionController.dispose();
    _gridBloc.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return GridRowSelectionScope(
      controller: _rowSelectionController,
      child: MultiBlocProvider(
        providers: [
          BlocProvider<GridBloc>.value(value: _gridBloc),
          BlocProvider(
            create: (_) => PageAccessLevelBloc(view: widget.view)
              ..add(PageAccessLevelEvent.initial()),
          ),
        ],
        child: BlocListener<ActionNavigationBloc, ActionNavigationState>(
          listener: (context, state) {
            final action = state.action;
            if (action?.type == ActionType.openRow &&
                action?.objectId == widget.view.id) {
              final rowId = action!.arguments?[ActionArgumentKeys.rowId];
              if (rowId != null) _openRow(context, rowId);
            }
          },
          child: BlocConsumer<GridBloc, GridState>(
            listener: _onGridStateChanged,
            builder: (context, state) => state.loadingState.map(
              idle: (_) => const SizedBox.shrink(),
              loading: (_) => const Center(
                child: CircularProgressIndicator.adaptive(),
              ),
              finish: (result) => result.successOrFail.fold(
                (_) => _buildTimeline(context, state),
                (error) => Center(child: AppFlowyErrorPage(error: error)),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildTimeline(BuildContext context, GridState state) {
    final dateFields = state.fields
        .where((field) => field.fieldType == FieldType.DateTime)
        .toList();
    final selectedField = dateFields.firstWhereOrNull(
          (field) => field.id == _settings.dateFieldId,
        ) ??
        (dateFields.length == 1 ? dateFields.single : null);
    final selectedEndField = dateFields.firstWhereOrNull(
      (field) =>
          field.id == _settings.endDateFieldId && field.id != selectedField?.id,
    );
    final access = context.watch<PageAccessLevelBloc>().state;
    final workspaceState = context.watch<UserWorkspaceBloc?>()?.state;
    final workspace = workspaceState?.currentWorkspace?.workspaceId;
    final account = workspaceState?.userProfile.id.toString();
    final displayScope = !widget.shrinkWrap && selectedField != null &&
            widget.databaseController.viewId == widget.view.id &&
            workspace != null && workspace.isNotEmpty &&
            account != null && account.isNotEmpty && account != '0'
        ? (account: account, workspace: workspace, view: widget.view.id)
        : null;
    final displayLimit = displayScope != null && _displayScope == displayScope
        ? _displayLimit
        : TimelineDisplayLimit.all;
    // A finite window is for review, also during loading and scope changes.
    _displayReview = displayLimit != TimelineDisplayLimit.all;
    final editable = access.isEditable && !access.isLoadingLockStatus && !_displayReview;
    final visibleRows = state.rowInfos.take(state.visibleRows).toList();
    final isLoadingDates = selectedField != null &&
        visibleRows.any((row) => !_dateByRowId.containsKey(row.rowId) && !_dateReadErrors.contains(row.rowId));
    final primary = state.fields.firstWhereOrNull((field) => field.isPrimary);
    final protectsPrimaryTitle = primary != null && _protectsTitle(primary);
    final matchingRows = _searchQuery.isEmpty ? visibleRows : visibleRows.where((row) =>
      !protectsPrimaryTitle &&
          PersianSearch.matches(_rowTitles[row.rowId] ?? '', _searchQuery),).toList();
    final datedCandidates = matchingRows.where((row) {
      final range = _dateByRowId[row.rowId];
      return range != null;
    }).toList();
    final groups = _projectGroups(datedCandidates, state.fields);
    final dated = groups.expand((section) => section.rows).toList();
    final undated = matchingRows.where((row) {
      final range = _dateByRowId[row.rowId];
      return _dateByRowId.containsKey(row.rowId) && range == null;
    }).toList();

    final display = _displayReview ? TimelineDisplayWindow(
      dated.map((row) => row.rowId),
      displayLimit,
    ) : null;
    final window = display != null && display.truncated ? display : null;
    final sections = window == null ? groups : groups.map((group) {
      if (group.rows.isEmpty) return group;
      final rows = group.rows.where((row) => window.allowed.contains(row.rowId)).toList();
      return _TimelineGroupSection(group.category, rows, rows.length);
    }).toList();
    final datedRows = window == null ? dated :
        sections.expand((section) => section.rows).toList();
    final undatedRows = _displayReview ? const <RowInfo>[] : undated;
    final relationDates = displayScope == null || isLoadingDates
        ? const <String, TaskScheduleDates>{}
        : _timelineVisibleDates(datedRows);
    final relations = timelineDependencies(_dependencies, relationDates);
    final scheduleConflicts = !widget.shrinkWrap && !isLoadingDates && selectedField != null
        ? _timelineScheduleConflicts(datedRows)
        : const <TaskScheduleConflict>[];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!widget.shrinkWrap && !_displayReview)
          GridRowSelectionToolbar(controller: _rowSelectionController),
        _buildToolbar(
          context,
          dateFields,
          selectedField,
          selectedEndField,
          editable,
          undatedRows,
          state.rowInfos.length > state.visibleRows || isLoadingDates || _dateReadErrors.isNotEmpty,
          displayLimitControl: displayScope == null ? null : ListenableBuilder(
            listenable: _rowSelectionController,
            builder: (_, __) => TimelineDisplayLimitMenu(
              label: 'databaseTimeline.displayLimit.label'.tr(),
              value: displayLimit,
              labels: {
                for (final limit in TimelineDisplayLimit.values)
                  limit: limit.rows == null
                      ? 'databaseTimeline.displayLimit.all'.tr()
                      : _localizedDigits(limit.rows.toString()),
              },
              onChanged: isLoadingDates || _displayLimitBusy ? null : (value) {
                if (!mounted || _displayLimitBusy) return;
                setState(() {
                  _displayScope = displayScope;
                  _displayLimit = value;
                });
              },
            ),
          ),
        ),
        if (display != null && !isLoadingDates)
          Padding(
            padding: const EdgeInsetsDirectional.fromSTEB(12, 0, 12, 6),
            child: Semantics(
              liveRegion: true,
              child: Text('databaseTimeline.displayLimit.summary'.tr(args: [
                _localizedDigits(display.shown.toString()),
                _localizedDigits(display.total.toString()),
              ],),),
            ),
          ),
        if (_searchVisible) Padding(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          child: TextField(autofocus: true, onChanged: (value) {
            setState(() => _searchQuery = value.trim());
            if (_searchQuery.isNotEmpty) unawaited(_loadTitles(state));
          }, decoration: InputDecoration(hintText: 'databaseTimeline.searchHint'.tr(), prefixIcon: const Icon(Icons.search), isDense: true),),),
        if (_searchVisible && _searchLoading) const LinearProgressIndicator(minHeight: 2),
        if (relations.pairs.isNotEmpty)
          ListenableBuilder(
            listenable: _rowSelectionController,
            builder: (context, _) => Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton.icon(
                onPressed: _displayLimitBusy ? null : () => unawaited(
                  _showTimelineDependencies(context, state, relations, relationDates),
                ),
                icon: const Icon(Icons.account_tree_outlined),
                label: Text('databaseTimeline.dependencyList.title'.tr()),
              ),
            ),
          ),
        if (scheduleConflicts.isNotEmpty)
          ListenableBuilder(
            listenable: _rowSelectionController,
            builder: (context, _) => Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton.icon(
                key: const ValueKey('timeline-schedule-conflicts'),
                onPressed: _rowSelectionController.isSelecting
                    ? null
                    : () => unawaited(_showScheduleConflicts(context, scheduleConflicts)),
                icon: Icon(Icons.warning_amber, color: Theme.of(context).colorScheme.error),
                label: Text('databaseTimeline.scheduleConflicts'.tr(args: [
                  _localizedDigits(scheduleConflicts.length.toString()),
                ],),),
              ),
            ),
          ),
        if (_dateReadErrors.isNotEmpty) Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Row(children: [
          Expanded(child: Text('databaseTimeline.readDateFailed'.tr(args: [_localizedDigits(_dateReadErrors.length.toString())]))),
          TextButton(onPressed: _refreshDates, child: Text('databaseTimeline.retry'.tr())),
        ],),),
        if (selectedField == null)
          if (widget.shrinkWrap)
            SizedBox(
              height: 360,
              child: _buildSelectDatePrompt(dateFields.isEmpty),
            )
          else
            Expanded(child: _buildSelectDatePrompt(dateFields.isEmpty))
        else if (widget.shrinkWrap)
          SizedBox(
            height: 600,
            child: _buildTimelineBody(
              context,
              state,
              datedRows,
              sections,
              undatedRows,
              isLoadingDates,
              editable,
            ),
          )
        else
          Expanded(
            child: _buildTimelineBody(
              context,
              state,
              datedRows,
              sections,
              undatedRows,
              isLoadingDates,
              editable,
            ),
          ),
      ],
    );
  }

  Widget _buildToolbar(
    BuildContext context,
    List<FieldInfo> dateFields,
    FieldInfo? selectedField,
    FieldInfo? selectedEndField,
    bool editable,
    List<RowInfo> undatedRows,
    bool moreDates, {
    Widget? displayLimitControl,
  }) {
    final colors = Theme.of(context).colorScheme;
    final isRtl = Directionality.of(context) == TextDirection.rtl;
    return Theme(
      data: databaseFeatureTheme(context),
      child: Padding(
        padding: const EdgeInsetsDirectional.fromSTEB(10, 4, 10, 4),
        child: Wrap(spacing: 4, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            IconButton(
              tooltip: _showTaskTable
                  ? 'databaseTimeline.hideTable'.tr()
                  : 'databaseTimeline.showTable'.tr(),
              onPressed: _savingTableVisibility || _savingLayout ? null : () => _toggleTaskTable(editable),
              icon: Icon(
                _showTaskTable
                    ? (isRtl
                        ? Icons.keyboard_double_arrow_left
                        : Icons.keyboard_double_arrow_right)
                    : (isRtl
                        ? Icons.keyboard_double_arrow_right
                        : Icons.keyboard_double_arrow_left),
                size: 18,
              ),
            ),
            if (displayLimitControl != null) displayLimitControl,
            if (_settings.showSourceTitle) Text(_sourceTitle ?? _currentView.name, style: Theme.of(context).textTheme.titleSmall),
            Text(_activeDateDrag == null ? _formatRangeLabel() :
              '${_formatTaskDate(_activeDateDrag!.preview.start)} – ${_formatTaskDate(_activeDateDrag!.preview.end)}',
              style: Theme.of(context).textTheme.bodySmall,),
            PopupMenuButton<TimelineScale>(
              enabled: !_savingLayout &&
                  !_savingScale &&
                  _activeDateDrag == null &&
                  _creationAnchor == null,
              tooltip: 'databaseTimeline.scale'.tr(),
              onSelected: (scale) => _saveScale(scale, editable: editable),
              itemBuilder: (_) => [for (final scale in TimelineScale.values)
                PopupMenuItem(value: scale, child: Row(children: [
                  SizedBox(width: 20, child: scale == _settings.scale ? Icon(Icons.check, size: 16, color: colors.primary) : null),
                  Text(_scaleLabel(scale)),
                ],),),],
              child: Padding(padding: const EdgeInsets.all(8), child: Row(mainAxisSize: MainAxisSize.min, children: [
                Text(_scaleLabel(_settings.scale)), const Icon(Icons.expand_more, size: 16),
              ],),),),
            IconButton(
              tooltip: 'databaseTimeline.previousRange'.tr(),
              onPressed: () => _moveRange(-1),
              icon: Icon(
                isRtl ? Icons.chevron_right : Icons.chevron_left,
                size: 20,
              ),
            ),
            TextButton(onPressed: () => _goToDate(DateTime.now()), child: Text('databaseTimeline.today'.tr())),
            IconButton(
              tooltip: 'databaseTimeline.nextRange'.tr(),
              onPressed: () => _moveRange(1),
              icon: Icon(
                isRtl ? Icons.chevron_left : Icons.chevron_right,
                size: 20,
              ),
            ),
            if (!_displayReview) TextButton(onPressed: selectedField == null ? null : () => _showUndated(undatedRows, selectedField, editable, moreDates),
              child: Text('databaseTimeline.noDateCount'.tr(args: [
                _localizedDigits(undatedRows.length.toString()),
                moreDates ? '+' : '',
              ],),),),
            IconButton(
              tooltip: 'databaseTimeline.search'.tr(),
              icon: Icon(_searchVisible ? Icons.close : Icons.search, size: 18),
              onPressed: () => setState(() { _searchVisible = !_searchVisible; if (!_searchVisible) _searchQuery = ''; }),),
            TextButton.icon(onPressed: _calendarBusy ? null : _openCalendar,
              icon: const Icon(Icons.calendar_month_outlined, size: 16), label: Text('databaseTimeline.openCalendar'.tr()),),
            IconButton(
              tooltip: 'databaseTimeline.goToDate'.tr(),
              icon: const Icon(Icons.calendar_today_outlined, size: 18),
              onPressed: _canJumpDate ? _chooseTimelineDate : null,
            ),
            IconButton(
              tooltip: 'databaseTimeline.layoutSettings'.tr(),
              icon: const Icon(Icons.tune, size: 20),
              onPressed: _savingLayout ? null : () => _showTimelineSettings(dateFields, selectedField, selectedEndField, editable),),
            if (!_displayReview && !UniversalPlatform.isMobile)
              AppFlowyPopover(
                controller: _propertySettingsController,
                constraints: BoxConstraints.loose(const Size(360, 460)),
                direction: PopoverDirection.bottomWithCenterAligned,
                offset: const Offset(0, 8),
                triggerActions: PopoverTriggerFlags.none,
                child: IconButton(
                  tooltip: 'databaseTimeline.showProperties'.tr(),
                  onPressed: _propertySettingsController.show,
                  icon: const Icon(Icons.visibility_outlined, size: 18),
                ),
                popupBuilder: (_) => DatabaseCardPropertyVisibilitySettings(
                  databaseController: widget.databaseController,
                  settingsKey: appFlowyTimelineViewSettingsKey,
                  defaultVisiblePropertyIds: const <String>{},
                ),
              ),
            FilledButton.icon(onPressed: editable && selectedField != null && !_creatingRow
                ? () => _createRowOnDate(context, selectedField, _startOfDay(DateTime.now())) : null,
              icon: const Icon(Icons.add, size: 16), label: Text('databaseTimeline.newTask'.tr()),),
          ],),),
    );
  }

  Future<void> _loadSourceTitle() async {
    try {
      final result = await DatabaseViewBackendService(viewId: widget.view.id).getDatabaseId();
      if (result.isFailure) return;
      final owner = await DatabaseEventGetDefaultDatabaseViewId(DatabaseIdPB(value: result.getOrThrow())).send();
      if (owner.isFailure || !mounted) return;
      final id = owner.getOrThrow().value;
      if (!await RustPageAccessLevelRepositoryImpl().canReadPage(id)) return;
      final view = await ViewBackendService.getView(id);
      if (mounted && view.isSuccess) setState(() => _sourceTitle = view.getOrThrow().name);
    } catch (_) { /* Keep the current view name as fallback. */ }
  }

  Future<void> _openCalendar() async {
    if (_calendarBusy) return;
    setState(() => _calendarBusy = true);
    try {
      final access = RustPageAccessLevelRepositoryImpl();
      if (!await access.canReadPage(widget.view.id) || !mounted) return;
      final database = await DatabaseViewBackendService(viewId: widget.view.id).getDatabaseId();
      final views = await ViewBackendService.getAllViews();
      if (!mounted || database.isFailure || views.isFailure) throw StateError('Calendar unavailable');
      final candidates = views.getOrThrow().items.where((v) => v.layout == ViewLayoutPB.Calendar).toList();
      final matches = <ViewPB>[];
      for (final candidate in candidates) {
        if (!mounted) return;
        final result = await DatabaseViewBackendService(viewId: candidate.id).getDatabaseId();
        if (result.isSuccess && result.getOrThrow() == database.getOrThrow() && await access.canReadPage(candidate.id)) matches.add(candidate);
      }
      if (!mounted) return;
      if (matches.isEmpty) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          SnackBar(content: Text('databaseTimeline.calendarUnavailable'.tr())),
        );
        return;
      }
      final selected = matches.length == 1 ? matches.first :
        await showDatabaseFeatureDialog<ViewPB>(context: context, builder: (context) => AlertDialog(
          title: Text('databaseTimeline.chooseCalendarView'.tr()), content: SizedBox(width: 350, height: 260,
            child: ListView(children: [for (final view in matches) ListTile(title: Text(view.name),
              leading: const Icon(Icons.calendar_month), onTap: () => Navigator.pop(context, view),),],),),
        ),);
      if (selected == null || !mounted || !await access.canReadPage(selected.id) || !mounted) return;
      final fresh = await ViewBackendService.getView(selected.id);
      if (fresh.isFailure || !mounted) return;
      final view = fresh.getOrThrow();
      getIt<TabsBloc>().add(TabsEvent.openPlugin(plugin: view.plugin(), view: view));
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          SnackBar(content: Text('databaseTimeline.openCalendarFailed'.tr())),
        );
      }
    } finally { if (mounted) setState(() => _calendarBusy = false); }
  }

  Future<String> _readTitle(String rowId, FieldInfo field) async {
    if (_protectsTitle(field)) return '';
    final result = await CellBackendService.getCell(viewId: widget.view.id,
      cellContext: CellContext(fieldId: field.id, rowId: rowId),);
    if (result.isFailure) throw StateError('Title unavailable');
    final title = utf8.decode(result.getOrThrow().data, allowMalformed: true);
    return _protectsTitle(field) ? '' : title;
  }

  Future<void> _loadTitles(GridState state) async {
    if (_searchLoading || !mounted) return;
    final primary = state.fields.firstWhereOrNull((f) => f.isPrimary);
    if (primary == null) return;
    if (_protectsTitle(primary)) {
      setState(() {
        _rowTitles.clear();
        _searchLoading = false;
      });
      return;
    }
    final rows = state.rowInfos.take(state.visibleRows).where((r) => !_rowTitles.containsKey(r.rowId)).toList();
    if (rows.isEmpty) return;
    final generation = _searchGeneration;
    setState(() => _searchLoading = true);
    try {
      if (!await RustPageAccessLevelRepositoryImpl().canReadPage(widget.view.id) || !mounted || generation != _searchGeneration) return;
      for (var index = 0; index < rows.length; index += 12) {
        final batch = await Future.wait(rows.skip(index).take(12).map((row) async {
          try { return MapEntry(row.rowId, await _readTitle(row.rowId, primary)); }
          catch (_) { return MapEntry(row.rowId, ''); }
        }),);
        if (!mounted || generation != _searchGeneration) return;
        if (_protectsTitle(primary)) {
          setState(() {
            _rowTitles.clear();
            _searchLoading = false;
          });
          return;
        }
        setState(() => _rowTitles.addEntries(batch));
      }
    } finally { if (mounted && generation == _searchGeneration) setState(() => _searchLoading = false); }
  }

  bool get _canJumpDate =>
      !_displayLimitBusy && !_savingLayout && !_savingScale && !_dateJumpBusy;

  Future<void> _chooseTimelineDate() async {
    if (!_canJumpDate) return;
    final viewId = widget.view.id;
    final controller = widget.databaseController;
    final workspaces = context.read<UserWorkspaceBloc?>();
    final account = workspaces?.state.userProfile.id;
    final workspace = workspaces?.state.currentWorkspace?.workspaceId;
    final offset = _chartScrollController.hasClients
        ? _chartScrollController.offset
        : null;
    final initial = _geometry.dayAtOffset(offset);

    setState(() => _dateJumpBusy = true);
    DateTime? chosen;
    try {
      chosen = await _pickDate(initial);
    } catch (_) {
      return;
    } finally {
      if (mounted) setState(() => _dateJumpBusy = false);
    }

    if (!mounted || chosen == null || !_canJumpDate ||
        widget.view.id != viewId || !identical(widget.databaseController, controller)) {
      return;
    }
    final current = context.read<UserWorkspaceBloc?>()?.state;
    if (current?.userProfile.id != account ||
        current?.currentWorkspace?.workspaceId != workspace) {
      return;
    }
    _goToDate(chosen);
  }

  Future<DateTime?> _pickDate(DateTime initial) => showAppFlowyDatePicker(
    context: context, initialDate: initial, firstDate: DateTime(1900), lastDate: DateTime(2200),
    forcePersian: _usesPersianCalendar,
    allowJalaliTextInput: true,
  );

  Map<String, TaskScheduleDates> _timelineVisibleDates(List<RowInfo> rows) {
    final visibleDates = <String, TaskScheduleDates>{};
    for (final row in rows) {
      final date = _dateByRowId[row.rowId];
      if (date == null) continue;
      visibleDates[row.rowId] = (
        start: date.start,
        end: date.end,
        startTimed: date.includeTime,
        endTimed: date.hasSeparateEndDate ? date.endIncludeTime : date.includeTime,
      );
    }
    return visibleDates;
  }

  List<TaskScheduleConflict> _timelineScheduleConflicts(List<RowInfo> rows) =>
      _dependencies?.scheduleConflicts(_timelineVisibleDates(rows)) ?? const [];

  Future<void> _showTimelineDependencies(
    BuildContext pageContext,
    GridState snapshot,
    ({List<TimelineDependency> pairs, bool limited}) relations,
    Map<String, TaskScheduleDates> dates,
  ) async {
    final viewId = widget.view.id;
    final controller = widget.databaseController;
    final access = RustPageAccessLevelRepositoryImpl();
    final graph = _dependencies;
    final generation = _dateLoadGeneration;
    final limit = _displayLimit;
    final query = _searchQuery;
    final workspaceBloc = pageContext.read<UserWorkspaceBloc?>();
    final workspace = workspaceBloc?.state.currentWorkspace?.workspaceId;
    final account = workspaceBloc?.state.userProfile.id;
    final primary = snapshot.fields.firstWhereOrNull((field) => field.isPrimary);

    bool current() => mounted && pageContext.mounted &&
        workspace != null && account != null &&
        workspaceBloc?.state.currentWorkspace?.workspaceId == workspace &&
        workspaceBloc?.state.userProfile.id == account &&
        widget.view.id == viewId && identical(widget.databaseController, controller) &&
        identical(_gridBloc.state, snapshot) && identical(_dependencies, graph) &&
        generation == _dateLoadGeneration && query == _searchQuery && limit == _displayLimit &&
        !_displayLimitBusy;

    Future<bool> allowed() async {
      try {
        return current() && await access.canReadPage(viewId) && current();
      } catch (_) {
        return false;
      }
    }

    if (!await allowed() || !pageContext.mounted) return;
    final ids = <String>{
      ...relations.pairs.map((pair) => pair.before),
      ...relations.pairs.map((pair) => pair.after),
    }.toList();

    Future<Map<String, String>?> loadTitles() async {
      final titles = <String, String>{};
      if (!await allowed()) return null;
      if (primary == null) return titles;
      for (var start = 0; start < ids.length; start += 12) {
        if (!await allowed()) return null;
        final values = await Future.wait(
          ids.skip(start).take(12).map((id) async {
            try {
              return MapEntry(id, (await _readTitle(id, primary)).trim());
            } catch (_) {
              return MapEntry(id, '');
            }
          }),
        );
        if (!current()) return null;
        titles.addEntries(values.where((entry) => entry.value.isNotEmpty));
      }
      return await allowed() ? titles : null;
    }

    final titles = loadTitles();
    await showDatabaseFeatureDialog<void>(
      context: pageContext,
      builder: (dialogContext) => AlertDialog(
        title: Text('databaseTimeline.dependencyList.title'.tr()),
        content: SizedBox(
          width: 440,
          height: 340,
          child: BlocBuilder<GridBloc, GridState>(
            bloc: _gridBloc,
            builder: (_, __) => FutureBuilder<Map<String, String>?>(
              future: titles,
              builder: (_, result) {
                if (!current() ||
                    (result.connectionState == ConnectionState.done && result.data == null)) {
                  return Text('databaseTimeline.dependencyList.unavailable'.tr());
                }
                if (result.connectionState != ConnectionState.done) {
                  return const Center(child: CircularProgressIndicator.adaptive());
                }
                return TimelineDependencyList(
                  pairs: relations.pairs,
                  titles: result.data!,
                  searchLabel: 'databaseTimeline.dependencyList.search'.tr(),
                  clearFiltersLabel: 'databaseTimeline.dependencyList.clearFilters'.tr(),
                  emptyLabel: 'databaseTimeline.dependencyList.empty'.tr(),
                  untitledLabel: 'databaseTimeline.untitled'.tr(),
                  conflictLabel: 'databaseTimeline.dependencyList.overlap'.tr(),
                  linkTypeLabel: 'databaseTimeline.dependencyList.finishToStartOnly'.tr(),
                  schedule: dates,
                  formatConflict: (before, after, timed) {
                    final locale = dialogContext.locale.toLanguageTag();
                    String format(DateTime value) {
                      if (_usesPersianCalendar) {
                        return TimelineCalendar.dateLabel(value, includeTime: timed);
                      }
                      final date = DateFormat.yMd(locale).format(value);
                      return timed ? '$date ${DateFormat.jm(locale).format(value)}' : date;
                    }

                    return 'databaseTimeline.dependencyList.conflictDates'.tr(
                      args: [format(before), format(after)],
                    );
                  },
                  onlyConflictsLabel: (count) => 'databaseTimeline.dependencyList.onlyConflicts'.tr(
                    args: [NumberFormat.decimalPattern(dialogContext.locale.toLanguageTag()).format(count)],
                  ),
                  noVisibleConflictsLabel: 'databaseTimeline.dependencyList.noVisibleConflicts'.tr(),
                  noMatchingConflictsLabel: 'databaseTimeline.dependencyList.noMatchingConflicts'.tr(),
                  moreLabel: 'databaseTimeline.dependencyList.more'.tr(),
                  orderLabels: (
                    label: 'databaseTimeline.dependencyList.orderLabel'.tr(),
                    view: 'databaseTimeline.dependencyList.orderView'.tr(),
                    predecessor: 'databaseTimeline.dependencyList.orderPredecessor'.tr(),
                    successor: 'databaseTimeline.dependencyList.orderSuccessor'.tr(),
                  ),
                  copyLabels: (
                    action: 'databaseTimeline.dependencyList.copyDisplayed'.tr(),
                    heading: 'databaseTimeline.dependencyList.copyHeading'.tr(),
                    copied: 'databaseTimeline.dependencyList.copySuccess'.tr(),
                    failed: 'databaseTimeline.dependencyList.copyFailed'.tr(),
                  ),
                  canCopy: () async =>
                      await allowed() && dialogContext.mounted && pageContext.mounted,
                  limitLabel: relations.limited ? 'databaseTimeline.dependencyList.limited'.tr() : null,
                  beforeLabel: (name) => 'databaseTimeline.conflictPrerequisite'.tr(args: [name]),
                  afterLabel: (name) => 'databaseTimeline.conflictTask'.tr(args: [name]),
                  onOpen: (id) async {
                    if (!await allowed() || !dialogContext.mounted || !pageContext.mounted) return;
                    Navigator.pop(dialogContext);
                    _openRow(pageContext, id);
                  },
                );
              },
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: Text('databaseTimeline.close'.tr()),
          ),
        ],
      ),
    );
  }

  Future<void> _showScheduleConflicts(
    BuildContext pageContext,
    List<TaskScheduleConflict> conflicts,
  ) async {
    final viewId = widget.view.id;
    final repository = RustPageAccessLevelRepositoryImpl();
    if (!await repository.canReadPage(viewId) ||
        !mounted || !pageContext.mounted || viewId != widget.view.id) {
      return;
    }
    final primary = _gridBloc.state.fields.firstWhereOrNull((field) => field.isPrimary);
    final titles = <String, Future<String?>>{};

    Future<String?> readTitle(String rowId) async {
      if (primary == null || !mounted || viewId != widget.view.id) return null;
      try {
        if (!await repository.canReadPage(viewId) || !mounted || viewId != widget.view.id) return null;
        final title = await _readTitle(rowId, primary);
        if (!await repository.canReadPage(viewId) || !mounted || viewId != widget.view.id) return null;
        return title.trim();
      } catch (_) {
        return null;
      }
    }

    await showDatabaseFeatureDialog<void>(
      context: pageContext,
      builder: (dialogContext) => AlertDialog(
        title: Text('databaseTimeline.scheduleConflicts'.tr(args: [
          _localizedDigits(conflicts.length.toString()),
        ],),),
        content: SizedBox(
          width: 440,
          height: 340,
          child: ListView.builder(
            itemCount: conflicts.length,
            itemBuilder: (_, index) {
              final conflict = conflicts[index];

              Widget endpoint(String rowId, String label) => TextButton(
                onPressed: () async {
                  if (!await repository.canReadPage(viewId) ||
                      !mounted || !pageContext.mounted || !dialogContext.mounted ||
                      viewId != widget.view.id || _rowSelectionController.isSelecting ||
                      _dependencies?.enabled != true ||
                      _dependencies?.has(conflict.taskId, conflict.prerequisiteId) != true ||
                      !_gridBloc.state.rowInfos.take(_gridBloc.state.visibleRows).any((row) => row.rowId == rowId)) {
                    return;
                  }
                  Navigator.pop(dialogContext);
                  _openRow(pageContext, rowId);
                },
                child: FutureBuilder<String?>(
                  future: titles.putIfAbsent(rowId, () => readTitle(rowId)),
                  builder: (context, snapshot) => Text(label.tr(args: [
                    snapshot.data?.isNotEmpty == true
                        ? snapshot.data!
                        : 'databaseTimeline.untitled'.tr(),
                  ],),),
                ),
              );

              return Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Wrap(
                  spacing: 6,
                  children: [
                    endpoint(conflict.prerequisiteId, 'databaseTimeline.conflictPrerequisite'),
                    endpoint(conflict.taskId, 'databaseTimeline.conflictTask'),
                  ],
                ),
              );
            },
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: Text('databaseTimeline.close'.tr()),
          ),
        ],
      ),
    );
  }

  Future<void> _showUndated(List<RowInfo> rows, FieldInfo field, bool editable, bool more) async {
    final pageContext = context;
    final primary = _gridBloc.state.fields.firstWhereOrNull((f) => f.isPrimary);
    final titles = <String, Future<String>>{};
    await showDatabaseFeatureDialog<void>(context: pageContext, builder: (dialogContext) => AlertDialog(
      title: Text('databaseTimeline.noDateCount'.tr(args: [
        _localizedDigits(rows.length.toString()),
        more ? '+' : '',
      ],),),
      content: SizedBox(width: 440, height: 360, child: Column(children: [
        if (more) Text('databaseTimeline.undatedRowsHint'.tr()),
        Expanded(child: rows.isEmpty ? Center(child: Text('databaseTimeline.undatedEmpty'.tr()))
          : ListView.builder(itemCount: rows.length, itemBuilder: (_, index) {
            final row = rows[index];
            return Row(children: [
              Expanded(child: ListTile(dense: true, title: FutureBuilder<String>(
                future: titles.putIfAbsent(row.rowId, () async {
                  if (primary == null || !await RustPageAccessLevelRepositoryImpl().canReadPage(widget.view.id)) {
                    return 'databaseTimeline.untitled'.tr();
                  }
                  return _readTitle(row.rowId, primary);
                }), builder: (context, snap) => Text(
                  snap.hasError
                      ? 'databaseTimeline.readTitleFailed'.tr()
                      : snap.data?.isNotEmpty == true
                          ? snap.data!
                          : 'databaseTimeline.untitled'.tr(),
                ),),
                onTap: () { Navigator.pop(dialogContext); _openRow(pageContext, row.rowId); },),),
              if (editable) IconButton(
                tooltip: 'databaseTimeline.setDate'.tr(),
                icon: const Icon(Icons.event_available, size: 18),
                onPressed: () async {
                  Navigator.pop(dialogContext);
                  final date = await _pickDate(DateTime.now());
                  if (date == null || !mounted || !await canWriteView(widget.view.id) || !mounted) return;
                  if (_effectiveDateFieldId(_gridBloc.state.fields) != field.id ||
                      !_dateByRowId.containsKey(row.rowId) || _dateByRowId[row.rowId] != null) {
                    return;
                  }
                  final latest = await CellBackendService.getCell(viewId: widget.view.id, cellContext: CellContext(fieldId: field.id, rowId: row.rowId));
                  if (latest.isFailure || !mounted || !await canWriteView(widget.view.id) || !mounted) return;
                  final data = latest.getOrThrow().data;
                  if (data.isNotEmpty && DateCellDataPB.fromBuffer(data).hasTimestamp()) { _refreshDates(); return; }
                  final result = await DateCellBackendService(viewId: widget.view.id, fieldId: field.id, rowId: row.rowId)
                      .update(date: date, includeTime: false, isRange: false);
                  if (!mounted) return;
                  if (result.isFailure) {
                    _restoreTimelineDateAfterSaveFailure();
                  }
                  else { _refreshDates(); _goToDate(date); }
                },),
            ],);
          },),),
        if (more) TextButton(onPressed: () { Navigator.pop(dialogContext); _gridBloc.add(const GridEvent.loadMoreRows()); }, child: Text('databaseTimeline.loadMoreRows'.tr())),
      ],),),
      actions: [TextButton(onPressed: () => Navigator.pop(dialogContext), child: Text('databaseTimeline.close'.tr()))],
    ),);
  }

  Future<void> _showTimelineSettings(List<FieldInfo> fields, FieldInfo? selected, FieldInfo? end, bool editable) async {
    final before = _settings;
    final beforeMode = _openMode;
    var draft = before;
    var startId = selected?.id;
    var endId = end?.id;
    var mode = _openMode;
    final categoryFields = _gridBloc.state.fields.where(_supportsCategory).toList();
    final result = await showDatabaseFeatureDialog<(TimelineViewSettings, DatabasePageOpenMode)>(
      context: context, builder: (dialogContext) => StatefulBuilder(builder: (context, update) =>
        AlertDialog(title: Text('databaseTimeline.layoutTitle'.tr()),
          content: SizedBox(width: 380, child: SingleChildScrollView(child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.view_timeline_outlined),
                title: Text('databaseTimeline.layout'.tr()), trailing: Text('databaseTimeline.name'.tr()),),
              const Divider(),
              SwitchListTile(contentPadding: EdgeInsets.zero, title: Text('databaseTimeline.showSourceTitle'.tr()), value: draft.showSourceTitle,
                onChanged: editable ? (v) => update(() => draft = draft.copyWith(showSourceTitle: v)) : null,),
              SwitchListTile(contentPadding: EdgeInsets.zero, title: Text('databaseTimeline.showPageIcon'.tr()), value: draft.showPageIcon,
                onChanged: editable ? (v) => update(() => draft = draft.copyWith(showPageIcon: v)) : null,),
              DropdownButtonFormField<String>(value: startId, isExpanded: true,
                decoration: InputDecoration(labelText: 'databaseTimeline.timelineBy'.tr()),
                items: [for (final field in fields) DropdownMenuItem(value: field.id, child: Text(field.name))],
                onChanged: editable ? (id) => update(() { startId = id; if (endId == id) endId = null; }) : null,),
              SwitchListTile(contentPadding: EdgeInsets.zero, title: Text('databaseTimeline.separateStartEndDates'.tr()), value: endId != null,
                onChanged: editable && fields.any((f) => f.id != startId) && startId != null ? (v) => update(() {
                  endId = v ? fields.firstWhere((f) => f.id != startId).id : null;
                }) : null,),
              if (endId != null) DropdownButtonFormField<String>(value: endId, isExpanded: true,
                decoration: InputDecoration(labelText: 'databaseTimeline.endDateProperty'.tr()),
                items: [for (final field in fields.where((f) => f.id != startId)) DropdownMenuItem(value: field.id, child: Text(field.name))],
                onChanged: editable ? (id) => update(() => endId = id) : null,),
              SwitchListTile(contentPadding: EdgeInsets.zero, title: Text('databaseTimeline.showTable'.tr()), value: draft.showTable,
                onChanged: editable ? (v) => update(() => draft = draft.copyWith(showTable: v)) : null,),
              DropdownButtonFormField<DatabasePageOpenMode>(value: mode, isExpanded: true,
                decoration: InputDecoration(labelText: 'databaseTimeline.openPagesIn'.tr()),
                items: [for (final item in DatabasePageOpenMode.values)
                  DropdownMenuItem(value: item, child: Text('databaseFeed.openMode.${item.name}'.tr())),],
                onChanged: editable ? (v) { if (v != null) update(() => mode = v); } : null,),
              DropdownButtonFormField<String>(value: categoryFields.any((f) => f.id == draft.groupFieldId) ? draft.groupFieldId! : '', isExpanded: true,
                decoration: InputDecoration(labelText: 'databaseTimeline.groupBy'.tr()),
                items: [DropdownMenuItem(value: '', child: Text('databaseTimeline.noGrouping'.tr())), for (final f in categoryFields) DropdownMenuItem(value: f.id, child: Text(f.name))],
                onChanged: editable ? (v) => update(() => draft = draft.copyWith(groupFieldId: v, clearGroupFieldId: v == null || v.isEmpty)) : null,),
              DropdownButtonFormField<String>(value: categoryFields.any((f) => f.id == draft.colorFieldId) ? draft.colorFieldId! : '', isExpanded: true,
                decoration: InputDecoration(labelText: 'databaseTimeline.colorByProperty'.tr()),
                items: [DropdownMenuItem(value: '', child: Text('databaseTimeline.defaultValue'.tr())), for (final f in categoryFields) DropdownMenuItem(value: f.id, child: Text(f.name))],
                onChanged: editable ? (v) => update(() => draft = draft.copyWith(colorFieldId: v, clearColorFieldId: v == null || v.isEmpty)) : null,),
              const Divider(),
              ProjectDatabaseSettings(controller: widget.databaseController),
            ],),),),
          actions: [
            TextButton(onPressed: () => Navigator.pop(dialogContext), child: Text('databaseTimeline.close'.tr())),
            if (editable) FilledButton(onPressed: () => Navigator.pop(dialogContext, (
              draft.copyWith(dateFieldId: startId, endDateFieldId: endId, clearEndDateFieldId: endId == null), mode),),
              child: Text('databaseTimeline.save'.tr()),),
          ],
        ),),);
    if (result == null || !mounted || _savingLayout) return;
    if (!await canWriteView(widget.view.id) || !mounted) return;
    final (next, openMode) = result;
    setState(() => _savingLayout = true);
    try {
      final saved = await ViewBackendService.updateViewExtra(viewId: widget.view.id, update: (extra) {
        if (extra[appFlowyDatabaseViewKindKey] != appFlowyTimelineViewKind) throw StateError('Timeline changed');
        final current = TimelineViewSettings.fromExtra(jsonEncode(extra));
        if (current.dateFieldId != before.dateFieldId || current.endDateFieldId != before.endDateFieldId ||
            current.showTable != before.showTable || current.showPageIcon != before.showPageIcon ||
            current.showSourceTitle != before.showSourceTitle || current.groupFieldId != before.groupFieldId || current.colorFieldId != before.colorFieldId || _readOpenMode(jsonEncode(extra)) != beforeMode) {
          throw StateError('Timeline changed');
        }
        _mergeTimelineSettings(extra, {
          if (next.dateFieldId != null) 'date_field_id': next.dateFieldId,
          if (next.endDateFieldId != null) 'end_date_field_id': next.endDateFieldId,
          'show_table': next.showTable, 'show_page_icon': next.showPageIcon,
          'show_source_title': next.showSourceTitle, 'open_mode': openMode.name,
          if (next.groupFieldId != null) 'group_field_id': next.groupFieldId,
          if (next.colorFieldId != null) 'color_field_id': next.colorFieldId,
        }, removeKeys: {if (next.endDateFieldId == null) 'end_date_field_id',
          if (next.groupFieldId == null) 'group_field_id', if (next.colorFieldId == null) 'color_field_id',},);
      },);
      if (!mounted) return;
      if (saved.isFailure) throw StateError('Save failed');
      setState(() {
        _settings = TimelineViewSettings.fromExtra(saved.getOrThrow().extra);
        _showTaskTable = _settings.showTable; _openMode = openMode;
      });
      _invalidateCategories();
      _refreshDates();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          SnackBar(content: Text('databaseTimeline.layoutSaveFailed'.tr())),
        );
      }
    } finally { if (mounted) setState(() => _savingLayout = false); }
  }

  Widget _buildSelectDatePrompt(bool hasDateFields) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.view_timeline_outlined,
              size: 42,
              color: Theme.of(context).colorScheme.primary,
            ),
            const SizedBox(height: 12),
            Text(
              hasDateFields
                  ? 'databaseTimeline.chooseDateField'.tr()
                  : 'databaseTimeline.addDateField'.tr(),
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            Text(
              'databaseTimeline.dateRangeHint'.tr(),
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyMedium,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildTimelineBody(
    BuildContext context,
    GridState state,
    List<RowInfo> datedRows,
    List<_TimelineGroupSection> sections,
    List<RowInfo> undatedRows,
    bool isLoadingDates,
    bool editable,
  ) {
    final totalWidth = _visibleDays * _dayWidth;
    final colors = Theme.of(context).colorScheme;
    final showLoadMore = state.visibleRows < state.rowInfos.length;
    final allRows = [...datedRows, ...undatedRows];
    final positions = <String, int>{};
    var lane = 0;
    for (final section in sections) {
      if (section.category != null) lane++;
      for (final row in section.rows) { positions[row.rowId] = lane++; }
    }
    final now = DateTime.now();
    final todayX = !now.isBefore(_rangeStart) && now.isBefore(_rangeEndExclusive)
        ? _xForDate(now, timed: _hourly) : null;
    if (!_didPositionInitialDate) {
      _didPositionInitialDate = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted || !_chartScrollController.hasClients) return;
        final position = _chartScrollController.position;
        if (!position.hasContentDimensions) return;
        _chartScrollController.jumpTo(_scrollForDate(
          DateTime.now(), position.viewportDimension, position.maxScrollExtent,
        ),);
        _syncHeaderScroll();
      });
    }
    return LayoutBuilder(builder: (context, constraints) {
      final tableWidth = _showTaskTable && constraints.maxWidth >= 520
          ? math.min(_tableWidth, constraints.maxWidth * .42).toDouble() : 0.0;
      final chartWidth = math.max(totalWidth, constraints.maxWidth - tableWidth).toDouble();
      Widget tableCell(Widget child, {double? height}) => Container(
        width: tableWidth,
        height: height ?? _laneHeight,
        decoration: BoxDecoration(border: BorderDirectional(
          end: BorderSide(color: colors.outlineVariant),
          bottom: BorderSide(color: colors.outlineVariant),
        ),),
        alignment: AlignmentDirectional.centerStart,
        child: child,
      );
      Widget chartHeader() => Directionality(
        textDirection: TextDirection.ltr,
        child: SingleChildScrollView(
          controller: _headerScrollController,
          scrollDirection: Axis.horizontal,
          physics: const NeverScrollableScrollPhysics(),
          child: SizedBox(width: chartWidth, child: _buildDateHeader()),
        ),
      );
      Widget chartBody() => Directionality(
        textDirection: TextDirection.ltr,
        child: Scrollbar(
          controller: _chartScrollController,
          thumbVisibility: true,
          notificationPredicate: (notification) => notification.metrics.axis == Axis.horizontal,
          child: SingleChildScrollView(
            controller: _chartScrollController,
            scrollDirection: Axis.horizontal,
            child: SizedBox(width: chartWidth, child: Stack(children: [
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                CustomPaint(
                  foregroundPainter: _TimelineDependencyPainter(
                    _dependencyLinks(datedRows, totalWidth, positions: positions),
                    colors.onSurfaceVariant, colors.error, _laneHeight,
                  ),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    for (final section in sections) ...[
                      if (section.category != null) SizedBox(width: chartWidth, height: _laneHeight,
                        child: tableWidth == 0 ? _groupHeader(section) : ColoredBox(color: colors.surfaceContainerHighest.withValues(alpha: .25)),),
                      for (final row in section.rows)
                        _buildTimelineLane(context, row, _dateByRowId[row.rowId]!, totalWidth, editable),
                    ],
                  ],),
                ),
                if (tableWidth > 0) for (var index = 0; index < undatedRows.length; index++)
                  SizedBox(height: _laneHeight, width: chartWidth, child: Stack(children: [
                    _buildLaneGrid(context),
                    // Undated rows are scheduled from the toolbar.
                  ],),),
                if (editable) _buildCreationLane(context, state, totalWidth, chartWidth),
                if (allRows.isEmpty && !isLoadingDates)
                  Padding(padding: const EdgeInsets.all(16),
                    child: Text('databaseTimeline.empty'.tr()),),
                if (showLoadMore)
                  TextButton(
                    onPressed: () => _gridBloc.add(const GridEvent.loadMoreRows()),
                    child: Text('databaseTimeline.loadMore'.tr()),
                  ),
              ],),
              if (todayX != null)
                Positioned(top: 0, bottom: 0, left: todayX,
                  child: IgnorePointer(child: Container(
                    width: 1.5, color: colors.error,
                  ),),),
            ],),),
          ),
        ),
      );
      return Column(children: [
        if (isLoadingDates) const LinearProgressIndicator(minHeight: 2),
        Row(children: [
          if (tableWidth > 0) tableCell(
            Padding(padding: const EdgeInsets.symmetric(horizontal: 10),
              child: Text('databaseTimeline.taskName'.tr(),
                style: Theme.of(context).textTheme.bodySmall?.copyWith(color: colors.onSurfaceVariant),),),
            height: _headerHeight,
          ),
          Expanded(child: chartHeader()),
        ],),
        Expanded(child: Scrollbar(
          controller: _verticalScrollController,
          child: SingleChildScrollView(
            controller: _verticalScrollController,
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (tableWidth > 0)
                Column(children: [
                  for (final section in sections) ...[
                    if (section.category != null) tableCell(_groupHeader(section)),
                    for (final row in section.rows) tableCell(_buildTaskTableRow(context, row)),
                  ],
                  for (final row in undatedRows) tableCell(_buildTaskTableRow(context, row)),
                ],),
              Expanded(child: chartBody()),
            ],),
          ),
        ),),
      ],);
    },);
  }

  Widget _buildCreationLane(BuildContext context, GridState state, double totalWidth, double chartWidth) {
    final field = state.fields.firstWhereOrNull((f) => f.id == _effectiveDateFieldId(state.fields));
    final colors = Theme.of(context).colorScheme;
    DateTime dateAt(double x) {
      final units = _hourly ? 24 : 1;
      final index = (x / _dayWidth * units).floor().clamp(0, _visibleDays * units - 1).toInt();
      return TimelineCalendar.shift(_rangeStart, index, hourly: _hourly);
    }
    void clear() => setState(() { _creationAnchor = null; _creationCursor = null; });
    final first = _creationAnchor, last = _creationCursor;
    final step = _hourly ? _dayWidth / 24 : _dayWidth;
    final lo = first == null || last == null ? 0.0 : math.min(first, last);
    final hi = first == null || last == null ? 0.0 : math.max(first, last);
    return MouseRegion(cursor: _creatingRow || field == null ? SystemMouseCursors.basic : SystemMouseCursors.precise,
      child: GestureDetector(behavior: HitTestBehavior.opaque,
        onTapUp: field == null || _creatingRow ? null : (event) {
          if (event.localPosition.dx < totalWidth) unawaited(_createRowOnDate(context, field, dateAt(event.localPosition.dx), includeTime: _hourly));
        },
        onHorizontalDragStart: field == null || _creatingRow ? null : (event) {
          if (event.localPosition.dx >= totalWidth) return;
          setState(() { _creationAnchor = event.localPosition.dx; _creationCursor = _creationAnchor; });
        },
        onHorizontalDragUpdate: (event) {
          if (_creationAnchor == null) return;
          setState(() => _creationCursor = event.localPosition.dx.clamp(0.0, totalWidth - .01).toDouble());
        },
        onHorizontalDragCancel: clear,
        onHorizontalDragEnd: (event) {
          final start = _creationAnchor, end = _creationCursor;
          clear();
          if (field == null || start == null || end == null || _creatingRow) return;
          final from = dateAt(math.min(start, end));
          final to = dateAt(math.max(start, end));
          unawaited(_createRowOnDate(context, field, from, endDate: to, includeTime: _hourly));
        },
        child: SizedBox(width: chartWidth, height: _laneHeight, child: Stack(children: [
          _buildLaneGrid(context),
          if (first != null && last != null) Positioned(
            left: (lo / step).floor() * step, top: 4, bottom: 4,
            width: math.min(totalWidth - (lo / step).floor() * step, ((hi / step).floor() - (lo / step).floor() + 1) * step),
            child: DecoratedBox(decoration: BoxDecoration(color: colors.primary.withValues(alpha: .22),
              border: Border.all(color: colors.primary), borderRadius: BorderRadius.circular(4),),),),
          if (first == null) PositionedDirectional(start: 8, top: 4, bottom: 4, child: IgnorePointer(
            child: Row(children: [Icon(Icons.add, size: 16, color: colors.onSurfaceVariant), const SizedBox(width: 4),
              Text('databaseTimeline.creationHint'.tr(), style: TextStyle(color: colors.onSurfaceVariant)),],),),),
        ],),),),
    );
  }

  bool _supportsCategory(FieldInfo field) => field.fieldType == FieldType.SingleSelect || field.fieldType == FieldType.Checkbox;

  void _invalidateCategories() {
    _categoryGeneration++;
    _categories.clear();
    _categoryLoading = false;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) unawaited(_loadCategories(_gridBloc.state));
    });
  }

  Future<void> _loadCategories(GridState state) async {
    if (!mounted || _categoryLoading) return;
    final selected = {_settings.groupFieldId, _settings.colorFieldId}.whereType<String>().toSet();
    final fields = state.fields.where((f) => selected.contains(f.id) && _supportsCategory(f)).toList();
    final rows = state.rowInfos.take(state.visibleRows).toList();
    if (fields.isEmpty || !rows.any((row) => fields.any((f) => !(_categories[f.id]?.containsKey(row.rowId) ?? false)))) return;
    _categoryLoading = true;
    final generation = _categoryGeneration;
    try {
      if (!await RustPageAccessLevelRepositoryImpl().canReadPage(widget.view.id) || !mounted || generation != _categoryGeneration) return;
      for (final field in fields) {
        final map = _categories.putIfAbsent(field.id, () => {});
        final missing = rows.where((row) => !map.containsKey(row.rowId)).toList();
        for (var start = 0; start < missing.length; start += 12) {
          if (!mounted || generation != _categoryGeneration) return;
          final batch = await Future.wait(missing.skip(start).take(12).map((row) async {
            try {
              final result = await CellBackendService.getCell(viewId: widget.view.id,
                cellContext: CellContext(fieldId: field.id, rowId: row.rowId),);
              if (result.isFailure) {
                return MapEntry(
                  row.rowId,
                  _TimelineCategory('__error', 'databaseTimeline.categoryReadFailed'.tr()),
                );
              }
              final data = result.getOrThrow().data;
              if (field.fieldType == FieldType.Checkbox) {
                final checked = data.isNotEmpty && CheckboxCellDataPB.fromBuffer(data).isChecked;
                return MapEntry(row.rowId, _TimelineCategory(checked ? 'yes' : 'no', checked
                    ? 'databaseTimeline.completed'.tr()
                    : 'databaseTimeline.notCompleted'.tr(),
                  checked ? SelectOptionColorPB.Green : null,),);
              }
              final option = data.isEmpty ? null : SelectOptionCellDataPB.fromBuffer(data).selectOptions.firstOrNull;
              return MapEntry(row.rowId, option == null ? _TimelineCategory('__empty', 'databaseTimeline.noValue'.tr()) :
                _TimelineCategory(option.id, option.name, option.color),);
            } catch (_) {
              return MapEntry(
                row.rowId,
                _TimelineCategory('__error', 'databaseTimeline.categoryReadFailed'.tr()),
              );
            }
          }),);
          if (!mounted || generation != _categoryGeneration) return;
          setState(() => map.addEntries(batch));
        }
      }
    } finally { if (mounted && generation == _categoryGeneration) _categoryLoading = false; }
  }

  List<_TimelineGroupSection> _projectGroups(List<RowInfo> rows, List<FieldInfo> fields) {
    final byId = {for (final row in rows) row.rowId: row};
    _hierarchy = {};
    List<RowInfo> project(List<RowInfo> members) {
      final entries = _subItems.project(members.map((r) => r.rowId), _collapsedTasks);
      _hierarchy.addEntries(entries.map((entry) => MapEntry(entry.id, entry)));
      return [for (final entry in entries) byId[entry.id]!];
    }
    final groupId = _settings.groupFieldId;
    if (groupId == null || !fields.any((f) => f.id == groupId && _supportsCategory(f))) {
      return [_TimelineGroupSection(null, project(rows), rows.length)];
    }
    final labels = <String, _TimelineCategory>{};
    final members = <String, List<RowInfo>>{};
    for (final row in rows) {
      final cat = _categories[groupId]?[row.rowId] ??
          _TimelineCategory('__pending', 'databaseTimeline.loadingValue'.tr());
      labels[cat.id] = cat;
      members.putIfAbsent(cat.id, () => []).add(row);
    }
    return [for (final entry in members.entries) _TimelineGroupSection(labels[entry.key],
      _collapsedGroups.contains('$groupId:${entry.key}') ? const [] : project(entry.value), entry.value.length,),];
  }

  Widget _groupHeader(_TimelineGroupSection section) {
    final category = section.category!;
    final id = '${_settings.groupFieldId}:${category.id}';
    return InkWell(onTap: () => setState(() { if (!_collapsedGroups.add(id)) _collapsedGroups.remove(id); }),
      child: Padding(padding: const EdgeInsets.symmetric(horizontal: 8), child: Row(children: [
        Icon(_collapsedGroups.contains(id) ? Icons.chevron_left : Icons.expand_more, size: 16),
        const SizedBox(width: 4),
        if (category.color != null) ...[
          Icon(Icons.circle, size: 10, color: category.color!.toColor(context)), const SizedBox(width: 5),
        ],
        Flexible(child: Text(category.name, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.titleSmall)),
        const SizedBox(width: 8), Text(_localizedDigits(section.count.toString()), style: Theme.of(context).textTheme.bodySmall),
      ],),),);
  }

  Widget _buildTaskTableRow(BuildContext context, RowInfo row) {
    final entry = _hierarchy[row.rowId];
    return Padding(
      padding: EdgeInsetsDirectional.only(start: ((entry?.depth ?? 0).clamp(0, 7) * 10).toDouble()),
      child: Row(children: [
        if (entry != null && entry.childCount > 0) _expandTaskButton(entry)
        else if (_subItems.enabled) const SizedBox(width: 24),
        Expanded(child: _buildRowCard(context, _gridBloc.rowCache.getRow(row.rowId)?.rowMeta ?? row.rowMeta, primaryOnly: true)),
      ],),
    );
  }

  Widget _expandTaskButton(SubItemEntry entry) => SizedBox(width: 24, height: 28, child: IconButton(
    padding: EdgeInsets.zero, iconSize: 16,
    tooltip: _collapsedTasks.contains(entry.id)
        ? 'databaseTimeline.expandChildren'.tr()
        : 'databaseTimeline.collapseChildren'.tr(),
    onPressed: () => setState(() {
      if (!_collapsedTasks.add(entry.id)) _collapsedTasks.remove(entry.id);
    }),
    icon: Icon(_collapsedTasks.contains(entry.id)
        ? (Directionality.of(context) == TextDirection.rtl
            ? Icons.chevron_right
            : Icons.chevron_left)
        : Icons.expand_more,),
  ),);

  Widget _buildLaneGrid(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return SizedBox(
      width: _visibleDays * _dayWidth,
      height: _laneHeight,
      child: CustomPaint(painter: _TimelineLaneGridPainter(
        start: _rangeStart,
        count: _visibleDays,
        dayWidth: _dayWidth,
        persian: _usesPersianCalendar,
        hourly: _hourly,
        gridColor: colors.outlineVariant.withValues(alpha: .55),
        weekendColor: colors.surfaceContainerHighest.withValues(alpha: .25),
      ),),
    );
  }

  Widget _buildDateHeader() {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final today = DateTime.now();
    // At wider time scales show weekly or monthly labels rather than
    // squeezing one label into every narrow day column.
    final step = switch (_settings.scale) {
      TimelineScale.hours || TimelineScale.day || TimelineScale.week || TimelineScale.biWeek || TimelineScale.month => 1,
      TimelineScale.quarter || TimelineScale.year => 7,
      TimelineScale.fiveYears => 30,
    };
    final groups = <Widget>[];
    var start = 0;
    while (start < _visibleDays) {
      final first = _addCalendarDays(_rangeStart, start);
      final firstYear = _calendarYear(first);
      final firstMonth = _calendarMonth(first);
      var end = start + 1;
      while (end < _visibleDays) {
        final next = _addCalendarDays(_rangeStart, end);
        if (_settings.scale == TimelineScale.fiveYears
            ? _calendarYear(next) != firstYear
            : _calendarMonth(next) != firstMonth ||
                _calendarYear(next) != firstYear) {
          break;
        }
        end++;
      }
      final yearLabel = _localizedDigits(firstYear.toString());
      final monthLabel = _calendarMonthName(first);
      final name = _settings.scale == TimelineScale.fiveYears
          ? yearLabel
          : _hourly
              ? '${_localizedDigits(_calendarDay(first).toString())} '
                  '$monthLabel $yearLabel'
              : '$monthLabel $yearLabel';
      groups.add(Container(
        width: (end - start) * _dayWidth,
        alignment: AlignmentDirectional.centerStart,
        padding: const EdgeInsets.symmetric(horizontal: 6),
        decoration: BoxDecoration(border: BorderDirectional(
          end: BorderSide(color: colors.outlineVariant),
          bottom: BorderSide(color: colors.outlineVariant),
        ),),
        child: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis,
          style: theme.textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w600),),
      ),);
      start = end;
    }
    return SizedBox(height: _headerHeight, child: ColoredBox(
      color: colors.surface,
      child: Column(children: [
        SizedBox(height: 24, child: Row(children: groups)),
        SizedBox(height: _headerHeight - 24, child: Row(children: [
          if (_hourly)
            for (var day = 0; day < _visibleDays; day++)
              for (var hour = 0; hour < 24; hour++)
                Container(width: _dayWidth / 24, alignment: Alignment.center,
                  decoration: BoxDecoration(border: Border(bottom: BorderSide(color: colors.outlineVariant))),
                  child: Text(_localizedDigits('${hour.toString().padLeft(2, '0')}:00'),
                    style: theme.textTheme.labelSmall?.copyWith(color: colors.onSurfaceVariant),),),
          if (_settings.scale == TimelineScale.fiveYears)
            for (var month = 0; month < 60; month++)
              Builder(builder: (context) {
                final date = _addCalendarMonths(_rangeStart, month);
                final end = _addCalendarMonths(date, 1);
                return Container(width: _calendarDaysBetween(date, end) * _dayWidth,
                  alignment: Alignment.center, child: Text(_calendarMonthName(date),
                    maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.labelSmall,),);
              },),
          if (!_hourly && _settings.scale != TimelineScale.fiveYears)
          for (var index = 0; index < _visibleDays; index += step)
            Builder(builder: (context) {
              final date = _addCalendarDays(_rangeStart, index);
              final count = math.min(step, _visibleDays - index);
              final isToday = step == 1 && _sameDay(date, today);
              final label = _settings.scale == TimelineScale.fiveYears ? _calendarMonthName(date)
                  : step == 1 && (_settings.scale == TimelineScale.week || _settings.scale == TimelineScale.biWeek)
                  ? '${_weekdayLabel(date)} ${_dayNumberLabel(date)}'
                  : _dayNumberLabel(date);
              return Container(
                width: count * _dayWidth,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: isToday ? colors.error.withValues(alpha: .10) : null,
                  border: BorderDirectional(
                    end: BorderSide(color: colors.outlineVariant),
                    bottom: BorderSide(color: colors.outlineVariant),
                  ),
                ),
                child: Text(label, maxLines: 1, overflow: TextOverflow.clip,
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: isToday ? colors.error : colors.onSurfaceVariant,
                    fontWeight: isToday ? FontWeight.w700 : FontWeight.w400,
                  ),),
              );
            },),
        ],),),
      ],),
    ),);
  }

  (double, double) _dependencyBarBounds(_TimelineDateRange range, double totalWidth) {
    if (_hourly && range.includeTime && _intersectsVisibleRange(range)) {
      final left = _xForDate(range.start, timed: true).clamp(0.0, totalWidth).toDouble();
      final timedEnd = range.hasSeparateEndDate ? range.endIncludeTime : range.includeTime;
      final end = timedEnd ? _xForDate(range.end, timed: true) :
          (_calendarDaysBetween(_rangeStart, range.end) + 1) * _dayWidth;
      return (left, (end - left).clamp(math.min(_dayWidth / 48, totalWidth - left), totalWidth - left).toDouble());
    }
    final visibleStart = _startOfDay(_rangeStart);
    final visibleEnd = _addCalendarDays(_rangeEndExclusive, -1);
    final beforeWindow = range.end.isBefore(visibleStart);
    final afterWindow = range.start.isAfter(visibleEnd);
    final rangeStart = beforeWindow
        ? visibleStart
        : afterWindow
            ? visibleEnd
            : range.start.isBefore(visibleStart)
                ? visibleStart
                : _startOfDay(range.start);
    final rangeEnd = beforeWindow
        ? visibleStart
        : afterWindow
            ? visibleEnd
            : range.end.isAfter(visibleEnd)
                ? visibleEnd
                : _startOfDay(range.end);
    final daysFromStart = _calendarDaysBetween(visibleStart, rangeStart);
    final daysInRange =
        math.max(1, _calendarDaysBetween(rangeStart, rangeEnd) + 1).toDouble();
    final left = daysFromStart * _dayWidth;
    final width = math
        .min(totalWidth - left, math.max(_dayWidth, daysInRange * _dayWidth))
        .toDouble();
    return (left, width);
  }

  List<_TimelineDependencyLink> _dependencyLinks(List<RowInfo> rows, double totalWidth, {Map<String, int>? positions}) {
    final graph = _dependencies;
    if (graph == null || !graph.enabled || rows.isEmpty) return const [];
    final indices = positions ?? {for (var i = 0; i < rows.length; i++) rows[i].rowId: i};
    final result = <_TimelineDependencyLink>[];
    for (final row in rows) {
      final range = _dateByRowId[row.rowId]!;
      final (left, _) = _dependencyBarBounds(range, totalWidth);
      for (final id in graph.before(row.rowId)) {
        final index = indices[id];
        final prior = _dateByRowId[id];
        if (index == null || prior == null ||
            !_intersectsVisibleRange(prior) || !_intersectsVisibleRange(range)) {
          continue;
        }
        final (fromLeft, fromWidth) = _dependencyBarBounds(prior, totalWidth);
        final conflict = TaskDependencyGraph.overlaps(range.start, prior.end,
          timed: range.includeTime &&
              (prior.hasSeparateEndDate ? prior.endIncludeTime : prior.includeTime),);
        result.add(_TimelineDependencyLink(
          Offset((fromLeft + fromWidth - 4).clamp(0.0, totalWidth).toDouble(),
              (index + .5) * _laneHeight,),
          Offset((left + 4).clamp(0.0, totalWidth).toDouble(),
              (indices[row.rowId]! + .5) * _laneHeight,),
          conflict,
        ),);
      }
    }
    return result;
  }

  Widget _buildTimelineLane(
    BuildContext context,
    RowInfo row,
    _TimelineDateRange range,
    double totalWidth,
    bool editable,
  ) {
    final (left, width) = _dependencyBarBounds(range, totalWidth);
    final color = _categories[_settings.colorFieldId]?[row.rowId]?.color?.toColor(context);
    final offRange = !_intersectsVisibleRange(range) && _activeDateDrag?.rowId != row.rowId;
    final (markerLeft, markerWidth) = _geometry.offRangeMarker(
      before: range.end.isBefore(_rangeStart),
    );
    final rowMeta =
        _gridBloc.rowCache.getRow(row.rowId)?.rowMeta ?? row.rowMeta;
    final prerequisites = _dependencies?.enabled == true ? _dependencies!.before(row.rowId) : const <String>{};
    final conflicts = prerequisites.where((id) {
      final prior = _dateByRowId[id];
      if (prior == null) return false;
      return TaskDependencyGraph.overlaps(range.start, prior.end,
        timed: range.includeTime && (prior.hasSeparateEndDate ? prior.endIncludeTime : prior.includeTime),);
    }).length;
    final unknown = prerequisites.where((id) => _dateByRowId[id] == null).length;
    return SizedBox(
      key: ValueKey('timeline_lane_${row.rowId}'),
      height: _laneHeight,
      child: Stack(
        children: [
          Positioned.fill(child: _buildLaneGrid(context)),
          Positioned(
            top: 4,
            left: offRange ? markerLeft : left + 2,
            width: offRange ? markerWidth : math.max(1.0, width - 4),
            height: _laneHeight - 8,
            child: offRange
                ? Tooltip(
                    message: _formatTaskDate(range.start),
                    child: InkWell(
                      onTap: () => _goToDate(range.start),
                      child: Icon(range.end.isBefore(_rangeStart)
                          ? Icons.arrow_back : Icons.arrow_forward,
                        size: 16, color: Theme.of(context).colorScheme.onSurfaceVariant,),
                    ),
                  )
                : DragTarget<_DependencyDragPayload>(
              onWillAcceptWithDetails: (details) => editable &&
                details.data.viewId == widget.view.id && _canLink(details.data.rowId,row.rowId),
              onAcceptWithDetails: (details) => _linkTasks(details.data.rowId,row.rowId),
              builder: (context, candidates, rejected) => DecoratedBox(
                position: DecorationPosition.foreground,
                decoration: BoxDecoration(color: color?.withValues(alpha: .17), border: candidates.isEmpty ? (color == null ? null : Border.all(color: color.withValues(alpha: .75))) :
                  Border.all(color:Theme.of(context).colorScheme.primary,width:2),
                  borderRadius:BorderRadius.circular(4),),
                child: width < 40
                    ? Tooltip(
                        message: '${_formatTaskDate(range.start)} – ${_formatTaskDate(range.end)}',
                        child: GestureDetector(
                          onHorizontalDragStart: editable && !_rowSelectionController.isSelecting ? (_) => _startTimelineDateDrag(row.rowId, range, _TimelineDateDragMode.move) : null,
                          onHorizontalDragUpdate: editable ? _updateTimelineDateDrag : null,
                          onHorizontalDragEnd: editable ? (_) => _finishTimelineDateDrag(context) : null,
                          onHorizontalDragCancel: editable ? _cancelTimelineDateDrag : null,
                          child: Material(
                          color: (color ?? Theme.of(context).colorScheme.primary).withValues(alpha: .30),
                          borderRadius: BorderRadius.circular(4),
                          child: InkWell(
                            onTap: () => _rowSelectionController.isSelecting
                                ? _rowSelectionController.toggle(row.rowId)
                                : _openRow(context, row.rowId),
                          ),
                        ),
                        ),
                      )
                    : _buildTimelineCard(context,rowMeta:rowMeta,range:range,editable:editable),
              ),
            ),
          ),
          if (!offRange && width < 100 && left + width + 60 < totalWidth)
            Positioned(top: 4, left: left + width + 4,
              width: math.min(240.0, totalWidth - left - width - 4),
              height: _laneHeight - 8,
              child: Row(children: [
                if ((_hierarchy[row.rowId]?.childCount ?? 0) > 0)
                  _expandTaskButton(_hierarchy[row.rowId]!),
                Expanded(child: _buildRowCard(context, rowMeta, primaryOnly: true)),
              ],),),
          if (editable && _intersectsVisibleRange(range) && _dependencies?.enabled == true && !_rowSelectionController.isSelecting)
            Positioned(
              top: (_laneHeight - 22) / 2,
              left: (left + width).clamp(0.0, math.max(0.0,totalWidth-22)).toDouble(),
              child: Draggable<_DependencyDragPayload>(
                data: _DependencyDragPayload(widget.view.id,row.rowId),
                maxSimultaneousDrags: _savingDependency ? 0 : 1,
                feedback: Material(type:MaterialType.transparency,child:Icon(Icons.link,
                  color:Theme.of(context).colorScheme.primary,size:24,),),
                child: Tooltip(
                  message: 'databaseTimeline.connectNextTask'.tr(),
                  child: IconButton(
                    padding:EdgeInsets.zero,constraints:const BoxConstraints.tightFor(width:22,height:22),
                    iconSize:16,icon:const Icon(Icons.link),
                    onPressed:_savingDependency?null:()=>showDependenciesManager(context,
                      widget.databaseController,editable,taskId:row.rowId,),
                  ),
                ),
              ),
            ),
          if (prerequisites.isNotEmpty && _intersectsVisibleRange(range))
            Positioned(
              top: 0,
              left: left + 4,
              child: IgnorePointer(
                ignoring: false,
                child: Tooltip(
                  message: 'databaseTimeline.dependencySummary'.tr(args: [
                    _localizedDigits(prerequisites.length.toString()),
                    _localizedDigits(conflicts.toString()),
                    _localizedDigits(unknown.toString()),
                  ],),
                  child: Semantics(
                    label: conflicts > 0
                        ? 'databaseTimeline.dependencyDateConflict'.tr()
                        : 'databaseTimeline.hasPrerequisite'.tr(),
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: conflicts > 0 ? Theme.of(context).colorScheme.errorContainer
                          : Theme.of(context).colorScheme.secondaryContainer,
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 3),
                        child: Icon(conflicts > 0 ? Icons.warning_amber : Icons.link,
                          size: 14, color: conflicts > 0
                            ? Theme.of(context).colorScheme.onErrorContainer
                            : Theme.of(context).colorScheme.onSecondaryContainer,),
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildTimelineCard(
    BuildContext context, {
    required RowMetaPB rowMeta,
    required _TimelineDateRange range,
    required bool editable,
  }) {
    final selectionController =
        GridRowSelectionScope.maybeOf(context) ?? _rowSelectionController;
    final entry = _hierarchy[rowMeta.id];
    final card = Row(children: [
      if (entry != null && entry.childCount > 0) _expandTaskButton(entry),
      Expanded(child: _buildRowCard(context, rowMeta)),
    ],);
    if (selectionController.isSelecting) return card;
    if (!editable) return card;

    return Stack(
      fit: StackFit.expand,
      children: [
        GestureDetector(
          onHorizontalDragStart: (_) => _startTimelineDateDrag(
            rowMeta.id,
            range,
            _TimelineDateDragMode.move,
          ),
          onHorizontalDragUpdate: _updateTimelineDateDrag,
          onHorizontalDragEnd: (_) => _finishTimelineDateDrag(context),
          onHorizontalDragCancel: _cancelTimelineDateDrag,
          child: card,
        ),
        if (range.canResizeStart && !range.start.isBefore(_rangeStart))
          _buildDateResizeHandle(
            context,
            rowMeta.id,
            range,
            _TimelineDateDragMode.resizeStart,
            alignment: Alignment.centerLeft,
          ),
        if (range.canResizeEnd && range.end.isBefore(_rangeEndExclusive))
          _buildDateResizeHandle(
            context,
            rowMeta.id,
            range,
            _TimelineDateDragMode.resizeEnd,
            alignment: Alignment.centerRight,
          ),
      ],
    );
  }

  Widget _buildDateResizeHandle(
    BuildContext context,
    String rowId,
    _TimelineDateRange range,
    _TimelineDateDragMode mode, {
    required Alignment alignment,
  }) {
    return Align(
      alignment: alignment,
      child: Tooltip(
        message: (mode == _TimelineDateDragMode.resizeStart
                ? 'databaseTimeline.resizeStart'
                : 'databaseTimeline.resizeEnd')
            .tr(),
        child: SizedBox(
          width: 20,
          height: _laneHeight - 14,
          child: MouseRegion(
            cursor: SystemMouseCursors.resizeLeftRight,
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onHorizontalDragStart: (_) => _startTimelineDateDrag(
                rowId,
                range,
                mode,
              ),
              onHorizontalDragUpdate: _updateTimelineDateDrag,
              onHorizontalDragEnd: (_) => _finishTimelineDateDrag(context),
              onHorizontalDragCancel: _cancelTimelineDateDrag,
              child: Center(
                child: Container(
                  width: 3,
                  height: 20,
                  decoration: BoxDecoration(
                    color: Theme.of(context).colorScheme.primary.withValues(
                          alpha: .72,
                        ),
                    borderRadius: BorderRadius.circular(3),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  void _startTimelineDateDrag(
    String rowId,
    _TimelineDateRange range,
    _TimelineDateDragMode mode,
  ) {
    if (_displayReview) return;
    _activeDateDrag = _TimelineDateDrag(
      rowId: rowId,
      original: range,
      preview: range,
      mode: mode,
    );
  }

  void _updateTimelineDateDrag(DragUpdateDetails details) {
    final drag = _activeDateDrag;
    if (drag == null) return;

    drag.draggedPixels += details.delta.dx;
    final hourSnap = _hourly && drag.original.includeTime &&
        (!drag.original.hasSeparateEndDate || drag.original.endIncludeTime);
    final dayDelta = (drag.draggedPixels / _dayWidth * (hourSnap ? 24 : 1)).round();
    if (dayDelta == drag.previewedDayDelta) return;
    drag.previewedDayDelta = dayDelta;
    final preview = _previewDateRange(drag.original, drag.mode, dayDelta, hourly: hourSnap);
    if (_sameTimelineRange(preview, drag.preview)) return;

    setState(() {
      drag.preview = preview;
      _dateByRowId[drag.rowId] = preview;
    });
  }

  _TimelineDateRange _previewDateRange(
    _TimelineDateRange range,
    _TimelineDateDragMode mode,
    int dayDelta, {bool hourly = false,}
  ) {
    DateTime shift(DateTime date, int amount) => TimelineCalendar.shift(date, amount, hourly: hourly);
    switch (mode) {
      case _TimelineDateDragMode.move:
        return range.copyWith(
          start: shift(range.start, dayDelta),
          end: shift(range.end, dayDelta),
          startCellEnd: shift(range.startCellEnd, dayDelta),
        );
      case _TimelineDateDragMode.resizeStart:
        final candidate = shift(range.start, dayDelta);
        final start = candidate.isAfter(range.end) ? range.end : candidate;
        final appliedDays = hourly ? (TimelineGeometry.daysBetween(range.start, start) * 24 + start.hour - range.start.hour) : _calendarDaysBetween(range.start, start);
        return range.copyWith(
          start: start,
          startCellEnd: range.endFieldId != null && range.startIsRange
              ? shift(range.startCellEnd, appliedDays)
              : range.startCellEnd,
        );
      case _TimelineDateDragMode.resizeEnd:
        final candidate = shift(range.end, dayDelta);
        final end = candidate.isBefore(range.start) ? range.start : candidate;
        return range.copyWith(
          end: end,
          startCellEnd: range.endFieldId == null ? end : range.startCellEnd,
          startIsRange: range.endFieldId == null ? true : range.startIsRange,
          endIncludeTime: range.endFieldId != null && !range.hasSeparateEndDate ? range.includeTime : range.endIncludeTime,
          hasSeparateEndDate:
              range.endFieldId == null ? range.hasSeparateEndDate : true,
        );
    }
  }

  Future<void> _finishTimelineDateDrag(BuildContext context) async {
    final drag = _activeDateDrag;
    if (drag == null) return;
    _activeDateDrag = null;
    if (_displayReview) {
      if (mounted) setState(() => _dateByRowId[drag.rowId] = drag.original);
      return;
    }
    if (_sameTimelineRange(drag.original, drag.preview)) return;

    if (_effectiveDateFieldId(_gridBloc.state.fields) !=
            drag.original.startFieldId ||
        _effectiveEndDateFieldId(_gridBloc.state.fields) !=
            drag.original.endFieldId) {
      if (mounted) {
        setState(() => _dateByRowId[drag.rowId] = drag.original);
      }
      return;
    }
    if (!await canWriteView(widget.view.id) || !mounted || !context.mounted ||
        _effectiveDateFieldId(_gridBloc.state.fields) != drag.original.startFieldId ||
        _effectiveEndDateFieldId(_gridBloc.state.fields) != drag.original.endFieldId) {
      if (mounted) _refreshDates();
      return;
    }
    final reminderBloc =
        drag.original.reminderId.isEmpty && drag.original.endReminderId.isEmpty
            ? null
            : context.read<ReminderBloc>();
    final shouldSaveSeparateEnd = drag.original.endFieldId != null &&
        (drag.preview.hasSeparateEndDate ||
            drag.mode == _TimelineDateDragMode.resizeEnd);
    var separateEndSaved = false;
    if (shouldSaveSeparateEnd) {
      final endResult = await DateCellBackendService(
        viewId: widget.view.id,
        fieldId: drag.original.endFieldId!,
        rowId: drag.rowId,
      ).update(
        date: drag.preview.end,
        includeTime: drag.preview.endIncludeTime,
        isRange: drag.preview.endIsRange,
      );
      final endSaveFailed = endResult.fold<bool>((_) => false, (_) => true);
      if (endSaveFailed) {
        _restoreTimelineDateAfterSaveFailure();
        return;
      }
      separateEndSaved = true;
    }

    if (!mounted || !await canWriteView(widget.view.id) || !mounted) {
      if (mounted) _restoreTimelineDateAfterSaveFailure();
      return;
    }
    final startResult = await DateCellBackendService(
      viewId: widget.view.id,
      fieldId: drag.original.startFieldId,
      rowId: drag.rowId,
    ).update(
      date: drag.preview.start,
      endDate: drag.preview.startIsRange ? drag.preview.startCellEnd : null,
      includeTime: drag.preview.includeTime,
      isRange: drag.preview.startIsRange,
    );
    final startSaveFailed = startResult.fold<bool>((_) => false, (_) => true);
    if (startSaveFailed) {
      if (separateEndSaved) {
        await _restoreSeparateEndDate(drag.rowId, drag.original);
      }
      _restoreTimelineDateAfterSaveFailure();
      return;
    }

    if (drag.original.start != drag.preview.start) {
      _updateTimelineReminder(
        reminderBloc,
        drag.original.reminderId,
        drag.original.start,
        drag.preview.start,
        drag.original.includeTime,
      );
    }
    if (separateEndSaved && drag.original.end != drag.preview.end) {
      _updateTimelineReminder(
        reminderBloc,
        drag.original.endReminderId,
        drag.original.end,
        drag.preview.end,
        drag.original.endIncludeTime,
      );
    }
  }

  Future<void> _restoreSeparateEndDate(
    String rowId,
    _TimelineDateRange range,
  ) async {
    final service = DateCellBackendService(
      viewId: widget.view.id,
      fieldId: range.endFieldId!,
      rowId: rowId,
    );
    if (range.hasSeparateEndDate) {
      await service.update(
        date: range.end,
        includeTime: range.endIncludeTime,
        isRange: range.endIsRange,
      );
      return;
    }
    await service.clear();
    if (range.endReminderId.isNotEmpty) {
      await service.update(
        reminderId: range.endReminderId,
        includeTime: range.endIncludeTime,
        isRange: range.endIsRange,
      );
    }
  }

  void _restoreTimelineDateAfterSaveFailure() {
    if (!mounted) return;
    _refreshDates();
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('databaseTimeline.dateSaveFailed'.tr())),
    );
  }

  void _updateTimelineReminder(
    ReminderBloc? reminderBloc,
    String reminderId,
    DateTime previousDate,
    DateTime updatedDate,
    bool includeTime,
  ) {
    if (reminderId.isEmpty || reminderBloc == null) return;
    final reminder = reminderBloc.state.reminders.firstWhereOrNull(
      (item) => item.id == reminderId,
    );
    if (reminder == null) return;

    final scheduledAt = reminder.scheduledAt.toDateTime();
    final option = ReminderOption.fromDateDifference(previousDate, scheduledAt);
    final nextScheduledAt = option == ReminderOption.custom
        ? updatedDate.subtract(previousDate.difference(scheduledAt))
        : option.getNotificationDateTime(updatedDate);
    reminderBloc.add(
      ReminderEvent.update(
        ReminderUpdate(
          id: reminder.id,
          scheduledAt: nextScheduledAt,
          includeTime: includeTime,
        ),
      ),
    );
  }

  void _cancelTimelineDateDrag() {
    final drag = _activeDateDrag;
    _activeDateDrag = null;
    if (drag == null || !mounted) return;
    setState(() => _dateByRowId[drag.rowId] = drag.original);
  }

  bool _sameTimelineRange(
    _TimelineDateRange first,
    _TimelineDateRange second,
  ) =>
      first.start.isAtSameMomentAs(second.start) &&
      first.end.isAtSameMomentAs(second.end) &&
      first.startFieldId == second.startFieldId &&
      first.endFieldId == second.endFieldId &&
      first.startIsRange == second.startIsRange &&
      first.includeTime == second.includeTime &&
      first.reminderId == second.reminderId &&
      first.startCellEnd.isAtSameMomentAs(second.startCellEnd) &&
      first.hasSeparateEndDate == second.hasSeparateEndDate &&
      first.endIncludeTime == second.endIncludeTime &&
      first.endIsRange == second.endIsRange &&
      first.endReminderId == second.endReminderId;

  Widget _buildRowCard(BuildContext context, RowMetaPB rowMeta, {bool primaryOnly = false}) {
    final selectionController =
        GridRowSelectionScope.maybeOf(context) ?? _rowSelectionController;
    final databaseController = _gridBloc.databaseController;
    final primaryField = databaseController.fieldController.fieldInfos
        .firstWhereOrNull((field) => field.isPrimary);
    final isSelecting = selectionController.isSelecting;
    final isSelected =
        selectionController.selectedRowIds.contains(rowMeta.id);
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Stack(
        fit: StackFit.passthrough,
        children: [
          RowCard(
            key: ValueKey('timeline_row_${rowMeta.id}'),
            fieldController: databaseController.fieldController,
            rowMeta: rowMeta,
            viewId: widget.view.id,
            rowCache: _gridBloc.rowCache,
            isEditing: false,
            cellBuilder: CardCellBuilder(
              databaseController: databaseController,
            ),
            onTap: (_) {
              if (isSelecting) {
                selectionController.toggle(rowMeta.id);
              } else {
                _openRow(context, rowMeta.id);
              }
            },
            onStartEditing: () {},
            onEndEditing: () {},
            styleConfiguration: RowCardStyleConfiguration(
              cellStyleMap: desktopBoardCardCellStyleMap(context, showPageIcon: _settings.showPageIcon),
              showAccessory: false,
              cardPadding: isSelecting
                  ? const EdgeInsets.fromLTRB(8, 4, 32, 4)
                  : const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
              hoverStyle: HoverStyle(
                hoverColor:
                    Theme.of(context).colorScheme.primary.withValues(alpha: .1),
                foregroundColorOnHover:
                    AFThemeExtension.of(context).onBackground,
              ),
            ),
            userProfile: _gridBloc.userProfile,
            isCompact: true,
            showCover: false,
            forcePrimary: true,
            visiblePropertyIds: primaryOnly && primaryField != null
                ? {primaryField.id}
                : _settings.visiblePropertyIds ?? (primaryField == null ? null : {primaryField.id}),
          ),
          if (isSelecting)
            PositionedDirectional(
              start: 4,
              top: 2,
              child: Semantics(
                label: 'grid.row.selectRow'.tr(),
                checked: isSelected,
                button: true,
                onTap: () => selectionController.toggle(rowMeta.id),
                child: IgnorePointer(
                  child: Icon(
                    isSelected
                        ? Icons.check_box
                        : Icons.check_box_outline_blank,
                    size: 22,
                    color: isSelected
                        ? Theme.of(context).colorScheme.primary
                        : Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  void _onGridStateChanged(BuildContext context, GridState state) {
    _rowSelectionController.retainRows(
      state.rowInfos.map((row) => row.rowId).toSet(),
    );
    state.loadingState.whenOrNull(
      finish: (result) {
        result.fold(
          (_) {
            if (widget.initialRowId != null && !_didOpenInitialRow) {
              _didOpenInitialRow = true;
              _openRow(context, widget.initialRowId!);
            }
          },
          (_) {},
        );
      },
    );
    _loadVisibleDates(state);
    if (_searchQuery.isNotEmpty) unawaited(_loadTitles(state));
  }

  void _loadVisibleDates(GridState state) {
    unawaited(_loadCategories(state));
    final fieldId = _effectiveDateFieldId(state.fields);
    if (fieldId == null) return;
    final endFieldId = _effectiveEndDateFieldId(state.fields);
    final field = state.fields.firstWhereOrNull((item) => item.id == fieldId);
    if (field == null || field.fieldType != FieldType.DateTime) return;

    final rows = state.rowInfos.take(state.visibleRows).toList();
    for (final row in rows) {
      if (_dateByRowId.containsKey(row.rowId) || _dateReadErrors.contains(row.rowId) || !_loadingRows.add(row.rowId)) {
        continue;
      }
      unawaited(
        _loadDateForRow(row, fieldId, endFieldId, _dateLoadGeneration),
      );
    }
  }

  String? _effectiveDateFieldId(List<FieldInfo> fields) {
    final configuredFieldId = _settings.dateFieldId;
    if (configuredFieldId != null &&
        fields.any(
          (field) =>
              field.id == configuredFieldId &&
              field.fieldType == FieldType.DateTime,
        )) {
      return configuredFieldId;
    }
    final dateFields =
        fields.where((field) => field.fieldType == FieldType.DateTime);
    return dateFields.length == 1 ? dateFields.single.id : null;
  }

  String? _effectiveEndDateFieldId(List<FieldInfo> fields) {
    final fieldId = _settings.endDateFieldId;
    if (fieldId == null || fieldId == _effectiveDateFieldId(fields)) {
      return null;
    }
    return fields.any(
      (field) => field.id == fieldId && field.fieldType == FieldType.DateTime,
    )
        ? fieldId
        : null;
  }

  Future<void> _loadDateForRow(
    RowInfo row,
    String fieldId,
    String? endFieldId,
    int generation,
  ) async {
    DateCellDataPB? cellData, endCellData;
    try {
      cellData = await _loadDateCell(row.rowId, fieldId);
      endCellData = endFieldId == null ? null : await _loadDateCell(row.rowId, endFieldId);
    } catch (_) {
      if (mounted && generation == _dateLoadGeneration) {
        setState(() {
          _loadingRows.remove(row.rowId); _dateReadErrors.add(row.rowId);
        });
      }
      return;
    }

    _TimelineDateRange? range;
    if (cellData != null && cellData.hasTimestamp()) {
      final start = _fromTimestamp(cellData.timestamp.toInt());
      final startCellEnd = cellData.isRange && cellData.hasEndTimestamp()
          ? _fromTimestamp(cellData.endTimestamp.toInt())
          : start;
      final endCellDate = endCellData != null && endCellData.hasTimestamp()
          ? _fromTimestamp(endCellData.timestamp.toInt())
          : null;
      final end = endCellDate ?? startCellEnd;
      range = _TimelineDateRange(
        start: start,
        end: end,
        startFieldId: fieldId,
        endFieldId: endFieldId,
        startIsRange: cellData.isRange,
        includeTime: cellData.includeTime,
        reminderId: cellData.reminderId,
        startCellEnd: startCellEnd,
        hasSeparateEndDate: endCellDate != null,
        endIncludeTime: endCellData?.includeTime ?? false,
        endIsRange: endCellData?.isRange ?? false,
        endReminderId: endCellData?.reminderId ?? '',
      );
    }

    if (!mounted ||
        _effectiveDateFieldId(_gridBloc.state.fields) != fieldId ||
        _effectiveEndDateFieldId(_gridBloc.state.fields) != endFieldId ||
        _dateLoadGeneration != generation) {
      return;
    }
    setState(() {
      _loadingRows.remove(row.rowId);
      _dateByRowId[row.rowId] = range;
    });
  }

  Future<DateCellDataPB?> _loadDateCell(String rowId, String fieldId) async {
    final cellContext = CellContext(fieldId: fieldId, rowId: rowId);
    final cachedData =
        _gridBloc.rowCache.cellCache.get<DateCellDataPB>(cellContext);
    if (cachedData != null) return cachedData;

    final result = await CellBackendService.getCell(
      viewId: widget.view.id,
      cellContext: cellContext,
    );
    return result.fold(
      (cell) {
        if (cell.data.isEmpty) return null;
        try {
          final parsed = DateCellDataPB.fromBuffer(cell.data);
          _gridBloc.rowCache.cellCache.insert(cellContext, parsed);
          return parsed;
        } catch (_) {
          throw const FormatException('Invalid date cell');
        }
      },
      (_) => throw StateError('Date read failed'),
    );
  }

  Future<void> _createRowOnDate(
    BuildContext context,
    FieldInfo dateField,
    DateTime date, {DateTime? endDate, bool includeTime = false,}
  ) async {
    if (_displayReview || _creatingRow || !await canWriteView(widget.view.id) ||
        !mounted || !context.mounted || _displayReview || _creatingRow) {
      return;
    }
    if (_effectiveDateFieldId(_gridBloc.state.fields) != dateField.id) return;
    final separateEnd = _effectiveEndDateFieldId(_gridBloc.state.fields);
    setState(() => _creatingRow = true);
    try {
    final result = await RowBackendService.createRow(
      viewId: widget.view.id,
      withCells: (builder) => builder.insertDate(dateField, date),
    );
    if (result.isFailure) throw StateError('Create failed');
    final row = result.getOrThrow();
    if (includeTime || endDate != null) {
      var complete = false;
      try {
        if (mounted && await canWriteView(widget.view.id) && mounted &&
            _effectiveDateFieldId(_gridBloc.state.fields) == dateField.id &&
            _effectiveEndDateFieldId(_gridBloc.state.fields) == separateEnd) {
          final start = await DateCellBackendService(viewId: widget.view.id, fieldId: dateField.id, rowId: row.id)
            .update(date: date, includeTime: includeTime, isRange: endDate != null && separateEnd == null,
              endDate: separateEnd == null ? endDate : null,);
          complete = start.isSuccess;
          if (complete && endDate != null && separateEnd != null) {
            complete = mounted && await canWriteView(widget.view.id) && mounted;
            if (complete) {
              final end = await DateCellBackendService(viewId: widget.view.id, fieldId: separateEnd, rowId: row.id)
                .update(date: endDate, includeTime: includeTime, isRange: false);
              complete = end.isSuccess;
            }
          }
        }
      } catch (_) { complete = false; }
      if (!complete && mounted) {
        ScaffoldMessenger.maybeOf(this.context)?.showSnackBar(
          SnackBar(content: Text('databaseTimeline.partialDateSave'.tr())),
        );
      }
    }
    if (mounted && context.mounted) { _refreshDates(); _goToDate(date); unawaited(_openRowNow(context, row)); }
    } catch (_) {
      if (mounted && context.mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          SnackBar(content: Text('databaseTimeline.createFailed'.tr())),
        );
      }
    } finally { if (mounted) setState(() => _creatingRow = false); }
  }

  void _openRow(BuildContext context, String rowId) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final rowCache = _gridBloc.rowCache;
      final rowMeta = rowCache.getRow(rowId)?.rowMeta;
      if (rowMeta == null) return;
      unawaited(_openRowNow(context, rowMeta));
    });
  }

  Future<void> _openRowNow(BuildContext context, RowMetaPB rowMeta) async {
    if (!mounted || !context.mounted) return;

    final mode = _openMode;
    if (mode == DatabasePageOpenMode.fullPage &&
        UniversalPlatform.isMobile && rowMeta.documentId.isNotEmpty &&
        !rowMeta.isDocumentEmpty) {
      await context.push(
        MobileRowDetailPage.routeName,
        extra: {
          MobileRowDetailPage.argRowId: rowMeta.id,
          MobileRowDetailPage.argDatabaseController: widget.databaseController,
        },
      );
      return;
    }
    if (mode == DatabasePageOpenMode.fullPage &&
        await _openDatabasePage(context, rowMeta)) {
      return;
    }
    if (!mounted || !context.mounted) return;

    await FlowyOverlay.show(
      context: context,
      builder: (_) => BlocProvider.value(
        value: context.read<UserWorkspaceBloc>(),
        child: RowDetailPage(
          databaseController: widget.databaseController,
          rowController: RowController(
            viewId: widget.view.id,
            rowMeta: rowMeta,
            rowCache: _gridBloc.rowCache,
          ),
          userProfile: _gridBloc.userProfile,
          sidePeek: mode == DatabasePageOpenMode.side &&
              !UniversalPlatform.isMobile,
        ),
      ),
    );
  }

  Future<bool> _openDatabasePage(
    BuildContext context,
    RowMetaPB rowMeta,
  ) async {
    try {
      Future<bool> canWrite(String viewId) async {
        final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
          viewId,
          failOnLookupError: true,
        );
        return access.fold(
          (level) => level == ShareAccessLevel.fullAccess ||
              level == ShareAccessLevel.readAndWrite,
          (_) => false,
        );
      }

      final currentViewResult = await ViewBackendService.getView(widget.view.id);
      final currentView = currentViewResult.fold((view) => view, (_) => null);
      if (currentView == null || !isTimelineDatabaseView(currentView) ||
          currentView.isLocked ||
          !await canWrite(currentView.id)) {
        return false;
      }

      final latestRowResult =
          await RowBackendService(viewId: widget.view.id).getRowMeta(rowMeta.id);
      final latestRow = latestRowResult.fold((row) => row, (_) => null);
      if (latestRow == null || latestRow.documentId.isEmpty ||
          latestRow.isDocumentEmpty ||
          latestRow.documentId != rowMeta.documentId) {
        return false;
      }

      final databaseResult =
          await DatabaseViewBackendService(viewId: widget.view.id).getDatabaseId();
      final databaseId = databaseResult.fold((id) => id, (_) => null);
      if (databaseId == null) return false;

      final documentResult = await ViewBackendService.getView(latestRow.documentId);
      final document = documentResult.fold((view) => view, (_) => null);
      if (document == null || document.isLocked ||
          !await canWrite(latestRow.documentId)) {
        return false;
      }

      final freshRowResult =
          await RowBackendService(viewId: widget.view.id).getRowMeta(rowMeta.id);
      final freshRow = freshRowResult.fold((row) => row, (_) => null);
      final freshViewResult = await ViewBackendService.getView(widget.view.id);
      final freshView = freshViewResult.fold((view) => view, (_) => null);
      if (!mounted || !context.mounted || freshRow == null ||
          freshRow.documentId != latestRow.documentId || freshView == null ||
          freshView.isLocked || !await canWrite(freshView.id)) {
        return false;
      }

      getIt<TabsBloc>().add(
        TabsEvent.openPlugin(
          plugin: DatabaseDocumentPlugin(
            data: DatabaseDocumentContext(
              view: freshView,
              databaseId: databaseId,
              rowId: latestRow.id,
              documentId: latestRow.documentId,
            ),
            pluginType: PluginType.databaseDocument,
          ),
          setLatest: false,
        ),
      );
      return true;
    } catch (_) {
      return false;
    }
  }

  DatabasePageOpenMode _readOpenMode(String extra) {
    try {
      final decoded = extra.isEmpty ? const {} : jsonDecode(extra);
      if (decoded is! Map) return DatabasePageOpenMode.center;
      final settings = decoded[appFlowyTimelineViewSettingsKey];
      if (settings is! Map) return DatabasePageOpenMode.center;
      return DatabasePageOpenMode.values.firstWhere(
        (mode) => mode.name == settings['open_mode'],
        orElse: () => DatabasePageOpenMode.center,
      );
    } on FormatException {
      return DatabasePageOpenMode.center;
    }
  }

  void _mergeTimelineSettings(
    Map<String, dynamic> extra,
    Map<String, Object?> updates,
    {Set<String> removeKeys = const {},}
  ) {
    final raw = extra[appFlowyTimelineViewSettingsKey];
    if (extra.containsKey(appFlowyTimelineViewSettingsKey) && raw is! Map) {
      throw const FormatException('Invalid timeline settings');
    }
    final settings = raw is Map
        ? Map<String, dynamic>.from(raw)
        : <String, dynamic>{};
    settings.addAll(updates);
    settings.removeWhere((key, _) => removeKeys.contains(key));
    extra[appFlowyTimelineViewSettingsKey] = settings;
  }

  Future<void> _toggleTaskTable(bool editable) async {
    if (_savingTableVisibility) return;
    final previous = _showTaskTable;
    final next = !previous;
    final viewId = widget.view.id;
    setState(() {
      _showTaskTable = next;
      _savingTableVisibility = editable;
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _syncHeaderScroll();
    });
    // Read-only users may customize their local viewport without changing
    // the shared database view configuration.
    if (!editable) return;
    try {
      if (!await canWriteView(viewId) || !mounted || widget.view.id != viewId) {
        throw StateError('Timeline view is not editable');
      }
      final result = await ViewBackendService.updateViewExtra(
        viewId: viewId,
        update: (extra) => _mergeTimelineSettings(extra, {'show_table': next}),
      );
      if (result.isFailure) throw StateError('Timeline settings failed');
      if (mounted && widget.view.id == viewId) {
        setState(() => _settings = _settings.copyWith(showTable: next));
      }
    } catch (_) {
      if (!mounted || widget.view.id != viewId) return;
      setState(() => _showTaskTable = previous);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('databaseTimeline.saveFailed'.tr())),
      );
    } finally {
      if (mounted && widget.view.id == viewId) {
        setState(() => _savingTableVisibility = false);
      }
    }
  }

  void _moveRange(int step) {
    _dateJumpGeneration++;
    final nextRangeStart = TimelineCalendar.advance(
      _rangeStart,
      _settings.scale,
      step,
      persian: _usesPersianCalendar,
    );
    setState(() => _rangeStart = nextRangeStart);
    _jumpChartToStart();
  }

  Future<void> _saveScale(TimelineScale scale, {bool editable = true}) async {
    if (scale == _settings.scale || _savingScale || _savingLayout || _activeDateDrag != null) return;
    _dateJumpGeneration++;
    final previousSettings = _settings;
    final previousRangeStart = _rangeStart;
    final newSettings = _settings.copyWith(scale: scale);
    setState(() {
      _settings = newSettings;
      _savingScale = editable;
      _rangeStart = _startForScale(_rangeStart, scale);
    });
    _jumpChartToStart();
    if (!editable) return;

    try {
      if (!await canWriteView(widget.view.id) || !mounted) throw StateError('Timeline is read-only');
      final result = await ViewBackendService.updateViewExtra(
        viewId: widget.view.id,
        update: (extra) {
          extra[appFlowyDatabaseViewKindKey] = appFlowyTimelineViewKind;
          _mergeTimelineSettings(extra, {'scale': scale.name});
        },
      );
      if (result.isFailure) throw StateError('Timeline settings failed');
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _settings = previousSettings;
        _rangeStart = previousRangeStart;
      });
      _jumpChartToStart();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('databaseTimeline.saveFailed'.tr())),
      );
    } finally { if (mounted) setState(() => _savingScale = false); }
  }

  void _jumpChartToStart() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && _chartScrollController.hasClients) {
        _chartScrollController.jumpTo(0);
        _syncHeaderScroll();
      }
    });
  }

  void _refreshDates() {
    setState(() {
      _dateLoadGeneration++;
      _dateByRowId.clear(); _dateReadErrors.clear();
      _loadingRows.clear();
    });
    _loadVisibleDates(_gridBloc.state);
  }

  bool _intersectsVisibleRange(_TimelineDateRange range) {
    return !range.end.isBefore(_rangeStart) &&
        range.start.isBefore(_rangeEndExclusive);
  }

  String _formatTaskDate(DateTime date) {
    if (_usesPersianCalendar) {
      return TimelineCalendar.dateLabel(date, includeTime: _hourly);
    }

    final locale = context.locale.toLanguageTag();
    final dateLabel = DateFormat.yMd(locale).format(date);
    return _hourly ? '$dateLabel ${DateFormat.jm(locale).format(date)}' : dateLabel;
  }

  String _formatRangeLabel() {
    final end = _addCalendarDays(_rangeEndExclusive, -1);
    if (!_usesPersianCalendar) {
      final dateFormat = DateFormat.yMMMd(context.locale.toLanguageTag());
      final first = dateFormat.format(_rangeStart);
      if (_hourly) return first;
      return '$first – ${dateFormat.format(end)}';
    }

    final first = Jalali.fromDateTime(_rangeStart).formatter;
    final last = Jalali.fromDateTime(end).formatter;
    if (_hourly) return '${_localizedDigits(first.d)} ${first.mN} ${_localizedDigits(first.y)}';
    return '${_localizedDigits(first.d)} ${first.mN} ${_localizedDigits(first.y)} – '
        '${_localizedDigits(last.d)} ${last.mN} ${_localizedDigits(last.y)}';
  }

  String _weekdayLabel(DateTime date) =>
      DateFormat.E(context.locale.toLanguageTag()).format(date);

  String _dayNumberLabel(DateTime date) =>
      _localizedDigits(_calendarDay(date).toString());

  int _calendarYear(DateTime date) => _usesPersianCalendar
      ? Jalali.fromDateTime(date).year
      : date.year;

  int _calendarMonth(DateTime date) => _usesPersianCalendar
      ? Jalali.fromDateTime(date).month
      : date.month;

  int _calendarDay(DateTime date) => _usesPersianCalendar
      ? Jalali.fromDateTime(date).day
      : date.day;

  String _calendarMonthName(DateTime date) => _usesPersianCalendar
      ? Jalali.fromDateTime(date).formatter.mN
      : DateFormat.MMMM(context.locale.toLanguageTag()).format(date);

  DateTime _startForScale(DateTime date, TimelineScale scale) =>
      TimelineCalendar.start(date, scale, persian: _usesPersianCalendar);

  DateTime _endExclusiveFor(DateTime start) => TimelineCalendar.advance(
        start,
        _settings.scale,
        1,
        persian: _usesPersianCalendar,
      );

  DateTime _addCalendarDays(DateTime date, int days) => TimelineCalendar.addDays(date, days);

  DateTime _addCalendarMonths(DateTime date, int months) =>
      TimelineCalendar.addMonths(date, months, persian: _usesPersianCalendar);

  int _calendarDaysBetween(DateTime start, DateTime end) {
    return TimelineGeometry.daysBetween(start, end);
  }

  DateTime _startOfDay(DateTime date) =>
      DateTime(date.year, date.month, date.day);

  DateTime _fromTimestamp(int timestamp) =>
      DateTime.fromMillisecondsSinceEpoch(timestamp * 1000);

  bool _sameDay(DateTime first, DateTime second) =>
      first.year == second.year &&
      first.month == second.month &&
      first.day == second.day;

  String _localizedDigits(String value) =>
      _usesPersianCalendar ? TimelineCalendar.digits(value) : value;

}

class _TimelineCategory {
  const _TimelineCategory(this.id, this.name, [this.color]);
  final String id, name;
  final SelectOptionColorPB? color;
}

class _TimelineGroupSection {
  const _TimelineGroupSection(this.category, this.rows, this.count);
  final _TimelineCategory? category;
  final List<RowInfo> rows;
  final int count;
}

class _TimelineDateRange {
  const _TimelineDateRange({
    required this.start,
    required this.end,
    required this.startFieldId,
    required this.endFieldId,
    required this.startIsRange,
    required this.includeTime,
    required this.reminderId,
    required this.startCellEnd,
    required this.hasSeparateEndDate,
    required this.endIncludeTime,
    required this.endIsRange,
    required this.endReminderId,
  });

  final DateTime start;
  final DateTime end;
  final String startFieldId;
  final String? endFieldId;
  final bool startIsRange;
  final bool includeTime;
  final String reminderId;
  final DateTime startCellEnd;
  final bool hasSeparateEndDate;
  final bool endIncludeTime;
  final bool endIsRange;
  final String endReminderId;

  bool get isRange => startIsRange || endFieldId != null;
  bool get canResizeStart => startIsRange || hasSeparateEndDate;
  bool get canResizeEnd => true;

  _TimelineDateRange copyWith({
    DateTime? start,
    DateTime? end,
    DateTime? startCellEnd,
    bool? hasSeparateEndDate,
    bool? startIsRange,
    bool? endIncludeTime,
  }) =>
      _TimelineDateRange(
        start: start ?? this.start,
        end: end ?? this.end,
        startFieldId: startFieldId,
        endFieldId: endFieldId,
        startIsRange: startIsRange ?? this.startIsRange,
        includeTime: includeTime,
        reminderId: reminderId,
        startCellEnd: startCellEnd ?? this.startCellEnd,
        hasSeparateEndDate: hasSeparateEndDate ?? this.hasSeparateEndDate,
        endIncludeTime: endIncludeTime ?? this.endIncludeTime,
        endIsRange: endIsRange,
        endReminderId: endReminderId,
      );
}

enum _TimelineDateDragMode { move, resizeStart, resizeEnd }

class _TimelineDateDrag {
  _TimelineDateDrag({
    required this.rowId,
    required this.original,
    required this.preview,
    required this.mode,
  });

  final String rowId;
  final _TimelineDateRange original;
  _TimelineDateRange preview;
  final _TimelineDateDragMode mode;
  double draggedPixels = 0;
  int previewedDayDelta = 0;
}

/// One lightweight painter replaces hundreds of day-cell widgets per row.
class _TimelineLaneGridPainter extends CustomPainter {
  const _TimelineLaneGridPainter({
    required this.start, required this.count, required this.dayWidth,
    required this.persian, required this.gridColor, required this.weekendColor,
    this.hourly = false,
  });
  final DateTime start;
  final int count;
  final double dayWidth;
  final bool persian;
  final bool hourly;
  final Color gridColor;
  final Color weekendColor;

  @override
  void paint(Canvas canvas, Size size) {
    final shade = Paint()..color = weekendColor;
    final line = Paint()..color = gridColor..strokeWidth = .7;
    if (dayWidth < 8) {
      var monthStart = DateTime(start.year, start.month);
      if (persian) {
        final month = Jalali.fromDateTime(start);
        monthStart = Jalali(month.year, month.month).toDateTime();
      }
      for (var i = 0; i <= 61; i++) {
        final index = TimelineGeometry.daysBetween(start, monthStart);
        if (index > count) break;
        if (index >= 0) canvas.drawLine(Offset(index * dayWidth, 0), Offset(index * dayWidth, size.height), line);
        monthStart = TimelineCalendar.addMonths(monthStart, 1, persian: persian);
      }
      canvas.drawLine(Offset(0, size.height - .5), Offset(size.width, size.height - .5), line);
      return;
    }
    for (var index = 0; index < count; index++) {
      final weekday = DateTime(start.year, start.month, start.day + index).weekday;
      final weekend = persian ? weekday == DateTime.friday
          : weekday == DateTime.saturday || weekday == DateTime.sunday;
      final x = index * dayWidth;
      if (weekend) canvas.drawRect(Rect.fromLTWH(x, 0, dayWidth, size.height), shade);
      if (hourly) {
        for (var hour = 1; hour < 24; hour++) {
          final dx = x + hour * dayWidth / 24;
          canvas.drawLine(Offset(dx, 0), Offset(dx, size.height), line);
        }
      }
      if (dayWidth >= 8) canvas.drawLine(Offset(x + dayWidth, 0), Offset(x + dayWidth, size.height), line);
    }
    canvas.drawLine(Offset(0, size.height - .5), Offset(size.width, size.height - .5), line);
  }

  @override
  bool shouldRepaint(covariant _TimelineLaneGridPainter old) =>
      old.start != start || old.count != count || old.dayWidth != dayWidth ||
      old.hourly != hourly || old.persian != persian || old.gridColor != gridColor || old.weekendColor != weekendColor;
}

class _TimelineDependencyLink {
  const _TimelineDependencyLink(this.from, this.to, this.conflict);
  final Offset from;
  final Offset to;
  final bool conflict;
}

/// Draw connectors only between loaded, visible dated rows. The overlay never
/// intercepts pointer input, selection, or timeline drag handles.
class _TimelineDependencyPainter extends CustomPainter {
  const _TimelineDependencyPainter(this.links, this.normal, this.warning, this.laneHeight);
  final List<_TimelineDependencyLink> links;
  final Color normal;
  final Color warning;
  final double laneHeight;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.clipRect(Offset.zero & size);
    for (final link in links) {
      final from = link.from;
      final to = link.to;
      final color = link.conflict ? warning : normal;
      final paint = Paint()
        ..color = color.withValues(alpha: .75)
        ..strokeWidth = 1.4
        ..style = PaintingStyle.stroke
        ..strokeJoin = StrokeJoin.round;
      // Use the gap between lanes when the successor starts before the
      // prerequisite ends. This keeps the connector out of the card centers.
      final gapY = (to.dy > from.dy ? to.dy - laneHeight / 2 : to.dy + laneHeight / 2)
          .clamp(0.0, size.height).toDouble();
      final exitX = (from.dx + 7).clamp(0.0, size.width).toDouble();
      final entryX = (to.dx - 7).clamp(0.0, size.width).toDouble();
      final path = Path()
        ..moveTo(from.dx, from.dy)
        ..lineTo(exitX, from.dy)
        ..lineTo(exitX, gapY)
        ..lineTo(entryX, gapY)
        ..lineTo(entryX, to.dy)
        ..lineTo(to.dx, to.dy);
      canvas.drawPath(path, paint);
      final arrow = Path()
        ..moveTo(to.dx - 5, to.dy - 3)
        ..lineTo(to.dx, to.dy)
        ..lineTo(to.dx - 5, to.dy + 3);
      canvas.drawPath(arrow, paint);
    }
    canvas.restore();
  }

  @override
  bool hitTest(Offset position) => false;

  @override
  bool shouldRepaint(covariant _TimelineDependencyPainter oldDelegate) =>
      oldDelegate.links != links || oldDelegate.normal != normal ||
      oldDelegate.warning != warning || oldDelegate.laneHeight != laneHeight;
}

class _DependencyDragPayload {
  const _DependencyDragPayload(this.viewId,this.rowId);
  final String viewId;
  final String rowId;
}
