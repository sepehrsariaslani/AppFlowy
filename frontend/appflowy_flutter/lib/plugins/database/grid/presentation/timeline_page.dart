import 'dart:async';
import 'dart:math' as math;

import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/row/row_cache.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/widgets/card/card.dart';
import 'package:appflowy/plugins/database/widgets/cell/card_cell_builder.dart';
import 'package:appflowy/plugins/database/widgets/cell/card_cell_style_maps/desktop_board_card_cell_style.dart';
import 'package:appflowy/plugins/database/widgets/row/row_detail.dart';
import 'package:appflowy/shared/flowy_error_page.dart';
import 'package:appflowy/workspace/application/action_navigation/action_navigation_bloc.dart';
import 'package:appflowy/workspace/application/action_navigation/navigation_action.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:collection/collection.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flowy_infra_ui/style_widget/hover.dart';
import 'package:flutter/material.dart' hide Card;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:shamsi_date/shamsi_date.dart';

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
  static const _dayWidth = 68.0;
  static const _laneHeight = 58.0;

  late final GridBloc _gridBloc = GridBloc(
    view: widget.view,
    databaseController: widget.databaseController,
    shrinkWrapped: widget.shrinkWrap,
  )..add(const GridEvent.initial());
  late TimelineViewSettings _settings;
  late DateTime _rangeStart;
  final ScrollController _chartScrollController = ScrollController();
  final Map<String, _TimelineDateRange?> _dateByRowId = {};
  final Set<String> _loadingRows = {};
  bool _didOpenInitialRow = false;
  int _dateLoadGeneration = 0;
  DatabaseCallbacks? _databaseCallbacks;

  DateTime get _rangeEndExclusive => _endExclusiveFor(_rangeStart);
  int get _visibleDays => _calendarDaysBetween(_rangeStart, _rangeEndExclusive);

  @override
  void initState() {
    super.initState();
    _settings = TimelineViewSettings.fromExtra(widget.view.extra);
    _rangeStart = _startForScale(DateTime.now(), _settings.scale);
    _databaseCallbacks = DatabaseCallbacks(
      onRowsUpdated: (rowIds, _) {
        final fieldId = _effectiveDateFieldId(_gridBloc.state.fields);
        if (fieldId == null) return;
        _dateLoadGeneration++;
        _dateByRowId.clear();
        _loadingRows.clear();
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) _loadVisibleDates(_gridBloc.state);
        });
      },
      onRowsDeleted: (rowIds) {
        if (!mounted) return;
        setState(() {
          for (final rowId in rowIds) {
            _dateByRowId.remove(rowId);
            _loadingRows.remove(rowId);
          }
        });
      },
    );
    widget.databaseController
        .addListener(onDatabaseChanged: _databaseCallbacks);
  }

  @override
  void dispose() {
    widget.databaseController.removeListener(
      onDatabaseChanged: _databaseCallbacks,
    );
    _chartScrollController.dispose();
    _gridBloc.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MultiBlocProvider(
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
    final editable = context.watch<PageAccessLevelBloc>().state.isEditable;
    final visibleRows = state.rowInfos.take(state.visibleRows).toList();
    final isLoadingDates =
        visibleRows.any((row) => !_dateByRowId.containsKey(row.rowId));
    final datedRows = visibleRows.where((row) {
      final range = _dateByRowId[row.rowId];
      return range != null && _intersectsVisibleRange(range);
    }).toList()
      ..sort(
        (left, right) => _dateByRowId[left.rowId]!
            .start
            .compareTo(_dateByRowId[right.rowId]!.start),
      );
    final undatedRows = visibleRows.where((row) {
      final range = _dateByRowId[row.rowId];
      return _dateByRowId.containsKey(row.rowId) && range == null;
    }).toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _buildToolbar(context, dateFields, selectedField, editable),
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
              undatedRows,
              isLoadingDates,
            ),
          )
        else
          Expanded(
            child: _buildTimelineBody(
              context,
              state,
              datedRows,
              undatedRows,
              isLoadingDates,
            ),
          ),
      ],
    );
  }

  Widget _buildToolbar(
    BuildContext context,
    List<FieldInfo> dateFields,
    FieldInfo? selectedField,
    bool editable,
  ) {
    final isRtl = Directionality.of(context) == TextDirection.rtl;
    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(16, 12, 16, 8),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          IconButton(
            tooltip: 'databaseTimeline.previousRange'.tr(),
            onPressed: () => _moveRange(-1),
            icon: Icon(
              isRtl ? Icons.chevron_right : Icons.chevron_left,
            ),
          ),
          IconButton(
            tooltip: 'databaseTimeline.nextRange'.tr(),
            onPressed: () => _moveRange(1),
            icon: Icon(
              isRtl ? Icons.chevron_left : Icons.chevron_right,
            ),
          ),
          OutlinedButton(
            onPressed: () => setState(
              () =>
                  _rangeStart = _startForScale(DateTime.now(), _settings.scale),
            ),
            child: Text('databaseTimeline.today'.tr()),
          ),
          Text(
            _formatRangeLabel(),
            style: Theme.of(context).textTheme.titleSmall,
          ),
          const SizedBox(width: 8),
          PopupMenuButton<TimelineScale>(
            enabled: editable,
            tooltip: 'databaseTimeline.scale'.tr(),
            onSelected: _saveScale,
            itemBuilder: (_) => TimelineScale.values
                .map(
                  (scale) => PopupMenuItem<TimelineScale>(
                    value: scale,
                    child: Row(
                      children: [
                        if (scale == _settings.scale)
                          const Icon(Icons.check, size: 18)
                        else
                          const SizedBox(width: 18),
                        const SizedBox(width: 8),
                        Text('databaseTimeline.scale_${scale.name}'.tr()),
                      ],
                    ),
                  ),
                )
                .toList(),
            child: OutlinedButton.icon(
              onPressed: null,
              icon: const Icon(Icons.date_range_outlined, size: 18),
              label:
                  Text('databaseTimeline.scale_${_settings.scale.name}'.tr()),
            ),
          ),
          const SizedBox(width: 8),
          PopupMenuButton<String>(
            enabled: editable && dateFields.isNotEmpty,
            tooltip: 'databaseTimeline.dateProperty'.tr(),
            onSelected: _saveDateField,
            itemBuilder: (_) => dateFields
                .map(
                  (field) => PopupMenuItem<String>(
                    value: field.id,
                    child: Row(
                      children: [
                        if (field.id == selectedField?.id)
                          const Icon(Icons.check, size: 18)
                        else
                          const SizedBox(width: 18),
                        const SizedBox(width: 8),
                        Text(field.name),
                      ],
                    ),
                  ),
                )
                .toList(),
            child: OutlinedButton.icon(
              onPressed: null,
              icon: const Icon(Icons.calendar_month_outlined, size: 18),
              label: Text(
                selectedField?.name ?? 'databaseTimeline.selectDateField'.tr(),
              ),
            ),
          ),
          OutlinedButton.icon(
            onPressed: editable && selectedField != null
                ? () => _createRowOnDate(
                      context,
                      selectedField,
                      _startOfDay(DateTime.now()),
                    )
                : null,
            icon: const Icon(Icons.add, size: 18),
            label: Text('databaseTimeline.newPage'.tr()),
          ),
          IconButton(
            tooltip: 'databaseTimeline.refresh'.tr(),
            onPressed: selectedField == null ? null : _refreshDates,
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
    );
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
    List<RowInfo> undatedRows,
    bool isLoadingDates,
  ) {
    final totalWidth = _visibleDays * _dayWidth;
    final showLoadMore = state.visibleRows < state.rowInfos.length;
    return Scrollbar(
      child: SingleChildScrollView(
        child: Directionality(
          textDirection: TextDirection.ltr,
          child: SingleChildScrollView(
            controller: _chartScrollController,
            scrollDirection: Axis.horizontal,
            child: SizedBox(
              width: math.max(totalWidth, 560),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (isLoadingDates)
                    const LinearProgressIndicator(minHeight: 2),
                  _buildDateHeader(),
                  for (final row in datedRows)
                    _buildTimelineLane(
                      context,
                      row,
                      _dateByRowId[row.rowId]!,
                      totalWidth,
                    ),
                  if (undatedRows.isNotEmpty) ...[
                    Padding(
                      padding:
                          const EdgeInsetsDirectional.fromSTEB(16, 22, 16, 8),
                      child: Text(
                        'databaseTimeline.noDate'.tr(),
                        style: Theme.of(context).textTheme.titleSmall,
                      ),
                    ),
                    for (final row in undatedRows)
                      _buildUndatedRow(context, row),
                  ],
                  if (datedRows.isEmpty && undatedRows.isEmpty)
                    Padding(
                      padding: const EdgeInsets.all(24),
                      child: Text('databaseTimeline.empty'.tr()),
                    ),
                  if (showLoadMore)
                    Padding(
                      padding: const EdgeInsets.all(16),
                      child: FlowyButton(
                        text: FlowyText(
                          'databaseTimeline.loadMore'.tr(),
                          color: Theme.of(context).colorScheme.primary,
                        ),
                        leftIcon: Icon(
                          Icons.expand_more,
                          color: Theme.of(context).colorScheme.primary,
                        ),
                        onTap: () =>
                            _gridBloc.add(const GridEvent.loadMoreRows()),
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

  Widget _buildDateHeader() {
    return SizedBox(
      height: 54,
      child: Row(
        children: List.generate(_visibleDays, (index) {
          final date = _addCalendarDays(_rangeStart, index);
          return Container(
            width: _dayWidth,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              border: BorderDirectional(
                end:
                    BorderSide(color: AFThemeExtension.of(context).borderColor),
                bottom:
                    BorderSide(color: AFThemeExtension.of(context).borderColor),
              ),
              color: _sameDay(date, DateTime.now())
                  ? Theme.of(context).colorScheme.primary.withValues(alpha: .08)
                  : Theme.of(context).colorScheme.surface,
            ),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(_weekdayLabel(date)),
                const SizedBox(height: 3),
                Text(
                  _dayNumberLabel(date),
                  style: Theme.of(context).textTheme.labelLarge?.copyWith(
                        fontWeight: _sameDay(date, DateTime.now())
                            ? FontWeight.w700
                            : null,
                      ),
                ),
              ],
            ),
          );
        }),
      ),
    );
  }

  Widget _buildTimelineLane(
    BuildContext context,
    RowInfo row,
    _TimelineDateRange range,
    double totalWidth,
  ) {
    final visibleStart = _startOfDay(_rangeStart);
    final visibleEnd = _addCalendarDays(_rangeEndExclusive, -1);
    final rangeStart = range.start.isBefore(visibleStart)
        ? visibleStart
        : _startOfDay(range.start);
    final rangeEnd =
        range.end.isAfter(visibleEnd) ? visibleEnd : _startOfDay(range.end);
    final daysFromStart = _calendarDaysBetween(visibleStart, rangeStart);
    final daysInRange =
        math.max(1, _calendarDaysBetween(rangeStart, rangeEnd) + 1).toDouble();
    final left = daysFromStart * _dayWidth;
    final width = math
        .min(totalWidth - left, math.max(160.0, daysInRange * _dayWidth))
        .toDouble();
    final rowMeta =
        _gridBloc.rowCache.getRow(row.rowId)?.rowMeta ?? row.rowMeta;
    return SizedBox(
      height: _laneHeight,
      child: Stack(
        children: [
          Positioned.fill(
            child: Row(
              children: List.generate(
                _visibleDays,
                (_) => Container(
                  width: _dayWidth,
                  decoration: BoxDecoration(
                    border: BorderDirectional(
                      end: BorderSide(
                        color: AFThemeExtension.of(context)
                            .borderColor
                            .withValues(alpha: .7),
                      ),
                      bottom: BorderSide(
                        color: AFThemeExtension.of(context)
                            .borderColor
                            .withValues(alpha: .7),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
          Positioned(
            top: 7,
            left: left + 4,
            width: math.max(1.0, width - 8),
            height: _laneHeight - 14,
            child: _buildRowCard(context, rowMeta),
          ),
        ],
      ),
    );
  }

  Widget _buildUndatedRow(BuildContext context, RowInfo row) {
    final rowMeta =
        _gridBloc.rowCache.getRow(row.rowId)?.rowMeta ?? row.rowMeta;
    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(16, 2, 16, 4),
      child: SizedBox(height: 44, child: _buildRowCard(context, rowMeta)),
    );
  }

  Widget _buildRowCard(BuildContext context, RowMetaPB rowMeta) {
    final databaseController = _gridBloc.databaseController;
    final primaryField = databaseController.fieldController.fieldInfos
        .firstWhereOrNull((field) => field.isPrimary);
    return Directionality(
      textDirection: Directionality.of(context),
      child: RowCard(
        key: ValueKey('timeline_row_${rowMeta.id}'),
        fieldController: databaseController.fieldController,
        rowMeta: rowMeta,
        viewId: widget.view.id,
        rowCache: _gridBloc.rowCache,
        isEditing: false,
        cellBuilder: CardCellBuilder(databaseController: databaseController),
        onTap: (_) => _openRow(context, rowMeta.id),
        onStartEditing: () {},
        onEndEditing: () {},
        styleConfiguration: RowCardStyleConfiguration(
          cellStyleMap: desktopBoardCardCellStyleMap(context),
          showAccessory: false,
          cardPadding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          hoverStyle: HoverStyle(
            hoverColor:
                Theme.of(context).colorScheme.primary.withValues(alpha: .1),
            foregroundColorOnHover: AFThemeExtension.of(context).onBackground,
          ),
        ),
        userProfile: _gridBloc.userProfile,
        isCompact: true,
        showCover: false,
        visiblePropertyIds: primaryField == null ? null : {primaryField.id},
      ),
    );
  }

  void _onGridStateChanged(BuildContext context, GridState state) {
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
  }

  void _loadVisibleDates(GridState state) {
    final fieldId = _effectiveDateFieldId(state.fields);
    if (fieldId == null) return;
    final field = state.fields.firstWhereOrNull((item) => item.id == fieldId);
    if (field == null || field.fieldType != FieldType.DateTime) return;

    final rows = state.rowInfos.take(state.visibleRows).toList();
    for (final row in rows) {
      if (_dateByRowId.containsKey(row.rowId) || !_loadingRows.add(row.rowId)) {
        continue;
      }
      unawaited(_loadDateForRow(row, fieldId, _dateLoadGeneration));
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

  Future<void> _loadDateForRow(
    RowInfo row,
    String fieldId,
    int generation,
  ) async {
    final cellContext = CellContext(fieldId: fieldId, rowId: row.rowId);
    DateCellDataPB? cellData =
        _gridBloc.rowCache.cellCache.get<DateCellDataPB>(cellContext);
    if (cellData == null) {
      final result = await CellBackendService.getCell(
        viewId: widget.view.id,
        cellContext: cellContext,
      );
      cellData = result.fold(
        (cell) {
          if (cell.data.isEmpty) return null;
          try {
            final parsed = DateCellDataPB.fromBuffer(cell.data);
            _gridBloc.rowCache.cellCache.insert(cellContext, parsed);
            return parsed;
          } catch (_) {
            return null;
          }
        },
        (_) => null,
      );
    }

    _TimelineDateRange? range;
    if (cellData != null && cellData.hasTimestamp()) {
      final start = _fromTimestamp(cellData.timestamp.toInt());
      final end = cellData.isRange && cellData.hasEndTimestamp()
          ? _fromTimestamp(cellData.endTimestamp.toInt())
          : start;
      range = _TimelineDateRange(start: start, end: end);
    }

    if (!mounted ||
        _effectiveDateFieldId(_gridBloc.state.fields) != fieldId ||
        _dateLoadGeneration != generation) {
      return;
    }
    setState(() {
      _loadingRows.remove(row.rowId);
      _dateByRowId[row.rowId] = range;
    });
  }

  Future<void> _saveDateField(String fieldId) async {
    if (fieldId == _settings.dateFieldId) return;
    final previousSettings = _settings;
    final newSettings = TimelineViewSettings(
      dateFieldId: fieldId,
      scale: _settings.scale,
    );
    _dateLoadGeneration++;
    setState(() {
      _settings = newSettings;
      _dateByRowId.clear();
      _loadingRows.clear();
    });
    final result = await ViewBackendService.updateViewExtra(
      viewId: widget.view.id,
      update: (extra) {
        extra[appFlowyDatabaseViewKindKey] = appFlowyTimelineViewKind;
        extra[appFlowyTimelineViewSettingsKey] = newSettings.toJson();
      },
    );
    result.fold(
      (_) => _loadVisibleDates(_gridBloc.state),
      (_) {
        if (mounted) {
          setState(() {
            _settings = previousSettings;
            _dateByRowId.clear();
            _loadingRows.clear();
            _dateLoadGeneration++;
          });
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('databaseTimeline.saveFailed'.tr())),
          );
          _loadVisibleDates(_gridBloc.state);
        }
      },
    );
  }

  Future<void> _createRowOnDate(
    BuildContext context,
    FieldInfo dateField,
    DateTime date,
  ) async {
    setState(() => _rangeStart = _startForScale(date, _settings.scale));
    _jumpChartToStart();
    final result = await RowBackendService.createRow(
      viewId: widget.view.id,
      withCells: (builder) => builder.insertDate(dateField, date),
    );
    result.fold(
      (_) {},
      (_) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('databaseTimeline.createFailed'.tr())),
          );
        }
      },
    );
  }

  void _openRow(BuildContext context, String rowId) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final rowCache = _gridBloc.rowCache;
      final rowMeta = rowCache.getRow(rowId)?.rowMeta;
      if (rowMeta == null) return;
      unawaited(
        FlowyOverlay.show(
          context: context,
          builder: (_) => BlocProvider.value(
            value: context.read<UserWorkspaceBloc>(),
            child: RowDetailPage(
              databaseController: widget.databaseController,
              rowController: RowController(
                viewId: widget.view.id,
                rowMeta: rowMeta,
                rowCache: rowCache,
              ),
              userProfile: _gridBloc.userProfile,
            ),
          ),
        ),
      );
    });
  }

  void _moveRange(int step) {
    final nextRangeStart = switch (_settings.scale) {
      TimelineScale.week => _addCalendarDays(_rangeStart, step * 7),
      TimelineScale.month => _addCalendarMonths(_rangeStart, step),
      TimelineScale.quarter => _addCalendarMonths(_rangeStart, step * 3),
    };
    setState(() => _rangeStart = nextRangeStart);
    _jumpChartToStart();
  }

  Future<void> _saveScale(TimelineScale scale) async {
    if (scale == _settings.scale) return;
    final previousSettings = _settings;
    final previousRangeStart = _rangeStart;
    final newSettings = _settings.copyWith(scale: scale);
    setState(() {
      _settings = newSettings;
      _rangeStart = _startForScale(_rangeStart, scale);
    });
    _jumpChartToStart();

    final result = await ViewBackendService.updateViewExtra(
      viewId: widget.view.id,
      update: (extra) {
        extra[appFlowyDatabaseViewKindKey] = appFlowyTimelineViewKind;
        extra[appFlowyTimelineViewSettingsKey] = newSettings.toJson();
      },
    );
    result.fold(
      (_) {},
      (_) {
        if (!mounted) return;
        setState(() {
          _settings = previousSettings;
          _rangeStart = previousRangeStart;
        });
        _jumpChartToStart();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('databaseTimeline.saveFailed'.tr())),
        );
      },
    );
  }

  void _jumpChartToStart() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_chartScrollController.hasClients) {
        _chartScrollController.jumpTo(0);
      }
    });
  }

  void _refreshDates() {
    setState(() {
      _dateLoadGeneration++;
      _dateByRowId.clear();
      _loadingRows.clear();
    });
    _loadVisibleDates(_gridBloc.state);
  }

  bool _intersectsVisibleRange(_TimelineDateRange range) {
    return !range.end.isBefore(_rangeStart) &&
        range.start.isBefore(_rangeEndExclusive);
  }

  String _formatRangeLabel() {
    final end = _addCalendarDays(_rangeEndExclusive, -1);
    if ((Intl.defaultLocale ?? '').toLowerCase().startsWith('fa')) {
      final startJalali = Jalali.fromDateTime(_rangeStart).formatter;
      final endJalali = Jalali.fromDateTime(end).formatter;
      return '${_persianDigits(startJalali.d)} ${startJalali.mN} '
          '${_persianDigits(startJalali.y)} – '
          '${_persianDigits(endJalali.d)} ${endJalali.mN} '
          '${_persianDigits(endJalali.y)}';
    }
    return '${DateFormat.MMMd().format(_rangeStart)} – ${DateFormat.MMMd().format(end)}';
  }

  String _weekdayLabel(DateTime date) {
    if ((Intl.defaultLocale ?? '').toLowerCase().startsWith('fa')) {
      return const ['ی', 'د', 'س', 'چ', 'پ', 'ج', 'ش'][date.weekday % 7];
    }
    return DateFormat.E().format(date);
  }

  String _dayNumberLabel(DateTime date) {
    final value = (Intl.defaultLocale ?? '').toLowerCase().startsWith('fa')
        ? Jalali.fromDateTime(date).formatter.d
        : DateFormat.d().format(date);
    return _persianDigits(value);
  }

  DateTime _startOfWeek(DateTime date) {
    final isPersian = (Intl.defaultLocale ?? '').toLowerCase().startsWith('fa');
    final daysFromStart = isPersian ? (date.weekday + 1) % 7 : date.weekday - 1;
    return _startOfDay(date).subtract(Duration(days: daysFromStart));
  }

  DateTime _startForScale(DateTime date, TimelineScale scale) {
    if (scale == TimelineScale.week) return _startOfWeek(date);

    final isPersian = (Intl.defaultLocale ?? '').toLowerCase().startsWith('fa');
    if (isPersian) {
      final jalaliDate = Jalali.fromDateTime(date);
      final month = scale == TimelineScale.quarter
          ? ((jalaliDate.month - 1) ~/ 3) * 3 + 1
          : jalaliDate.month;
      return Jalali(jalaliDate.year, month).toDateTime();
    }

    final month = scale == TimelineScale.quarter
        ? ((date.month - 1) ~/ 3) * 3 + 1
        : date.month;
    return DateTime(date.year, month);
  }

  DateTime _endExclusiveFor(DateTime start) {
    return switch (_settings.scale) {
      TimelineScale.week => start.add(const Duration(days: 7)),
      TimelineScale.month => _addCalendarMonths(start, 1),
      TimelineScale.quarter => _addCalendarMonths(start, 3),
    };
  }

  DateTime _addCalendarMonths(DateTime date, int months) {
    final isPersian = (Intl.defaultLocale ?? '').toLowerCase().startsWith('fa');
    if (isPersian) {
      final jalaliDate = Jalali.fromDateTime(date);
      final absoluteMonth =
          jalaliDate.year * 12 + jalaliDate.month - 1 + months;
      final year = absoluteMonth ~/ 12;
      final month = absoluteMonth % 12 + 1;
      return Jalali(year, month).toDateTime();
    }
    return DateTime(date.year, date.month + months);
  }

  DateTime _addCalendarDays(DateTime date, int days) {
    return DateTime(date.year, date.month, date.day + days);
  }

  int _calendarDaysBetween(DateTime start, DateTime end) {
    final startUtc = DateTime.utc(start.year, start.month, start.day);
    final endUtc = DateTime.utc(end.year, end.month, end.day);
    return endUtc.difference(startUtc).inDays;
  }

  DateTime _startOfDay(DateTime date) =>
      DateTime(date.year, date.month, date.day);

  DateTime _fromTimestamp(int timestamp) =>
      DateTime.fromMillisecondsSinceEpoch(timestamp * 1000);

  bool _sameDay(DateTime first, DateTime second) =>
      first.year == second.year &&
      first.month == second.month &&
      first.day == second.day;

  String _persianDigits(String value) {
    if (!(Intl.defaultLocale ?? '').toLowerCase().startsWith('fa')) {
      return value;
    }
    const digits = '۰۱۲۳۴۵۶۷۸۹';
    return value.replaceAllMapped(RegExp('[0-9]'), (match) {
      return digits[int.parse(match.group(0)!)];
    });
  }
}

class _TimelineDateRange {
  const _TimelineDateRange({required this.start, required this.end});

  final DateTime start;
  final DateTime end;
}
