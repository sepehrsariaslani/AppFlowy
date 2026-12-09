import 'dart:async';
import 'dart:collection';
import 'dart:convert';
import 'dart:math' as math;

import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/plugins/database/widgets/cell_editor/extension.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/row/row_cache.dart';
import 'package:appflowy/plugins/database/domain/chart_donut_category_colors.dart';
import 'package:appflowy/plugins/database/domain/chart_donut_category_order.dart';
import 'package:appflowy/plugins/database/domain/chart_donut_percentage.dart';
import 'package:appflowy/plugins/database/domain/chart_field_eligibility.dart';
import 'package:appflowy/plugins/database/domain/chart_filter.dart';
import 'package:appflowy/plugins/database/domain/chart_series_colors.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/domain/cell_listener.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/chart_cell_subscriptions.dart';
import 'package:appflowy/plugins/database/grid/presentation/chart_filter_dialog.dart';
import 'package:appflowy/shared/flowy_error_page.dart';
import 'package:appflowy/shared/date/localized_date_picker.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/select_option_entities.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/url_entities.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:shamsi_date/shamsi_date.dart';

SelectOptionColorPB? _selectOptionColorForChartName(String name) =>
    switch (name) {
      'purple' => SelectOptionColorPB.Purple,
      'pink' => SelectOptionColorPB.Pink,
      'lightPink' => SelectOptionColorPB.LightPink,
      'orange' => SelectOptionColorPB.Orange,
      'yellow' => SelectOptionColorPB.Yellow,
      'lime' => SelectOptionColorPB.Lime,
      'green' => SelectOptionColorPB.Green,
      'aqua' => SelectOptionColorPB.Aqua,
      'blue' => SelectOptionColorPB.Blue,
      _ => null,
    };

Color? _resolveChartColorName(
  String name,
  ColorScheme colorScheme,
  BuildContext context,
) {
  final optionColor = _selectOptionColorForChartName(name);
  if (optionColor != null) return optionColor.toColor(context);
  return switch (name) {
    'primary' => colorScheme.primary,
    'secondary' => colorScheme.secondary,
    'tertiary' => colorScheme.tertiary,
    _ => null,
  };
}

Color? _chartCustomSeriesColor(String? value) {
  final normalized = normalizeChartCustomColor(value);
  if (normalized == null) return null;
  return Color(0xFF000000 | int.parse(normalized.substring(1), radix: 16));
}

String _seriesColorLabel(DatabaseChartSeriesColor color) =>
    _selectOptionColorForChartName(color.name)?.colorName() ??
    'databaseChart.seriesColor_${color.name}'.tr();

String _donutCategoryColorLabel(DatabaseChartDonutCategoryColor color) =>
    _selectOptionColorForChartName(color.name)?.colorName() ??
    'databaseChart.donutCategoryColor_${color.name}'.tr();

/// Limits active backend cell reads across the entire dashboard. Cancelled
/// chart generations never start new queued requests.
class ChartReadPool {
  ChartReadPool({required this.maxConcurrent}) : assert(maxConcurrent > 0);
  final int maxConcurrent;
  final Queue<Completer<void>> _waiting = Queue();
  int _active = 0;

  Future<T> run<T>(Future<T> Function() action) async {
    if (_active >= maxConcurrent) {
      final waiter = Completer<void>();
      _waiting.add(waiter);
      await waiter.future;
    } else {
      _active++;
    }
    try {
      return await action();
    } finally {
      if (_waiting.isNotEmpty) {
        _waiting.removeFirst().complete();
      } else {
        _active--;
      }
    }
  }
}

class ChartPage extends StatefulWidget {
  const ChartPage({
    super.key,
    required this.view,
    required this.databaseController,
    this.shrinkWrap = false,
    this.sharedGridBloc,
    this.readPool,
    this.cardSettings,
    this.onSaveCardSettings,
    this.allowCardEdits = true,
    this.sourceComputedFieldIds = const {},
    this.authorizeRead,
    this.plotHeight = 380,
    this.compactToolbar = false,
  }) : assert(databaseController != null || sharedGridBloc != null);

  final ViewPB view;
  final DatabaseController? databaseController;
  final bool shrinkWrap;
  final BlocBase<GridState>? sharedGridBloc;
  final ChartReadPool? readPool;
  final ChartViewSettings? cardSettings;
  final Future<bool> Function(ChartViewSettings previous, ChartViewSettings next)? onSaveCardSettings;
  final bool allowCardEdits;
  final Set<String> sourceComputedFieldIds;
  final Future<bool> Function()? authorizeRead;
  final double plotHeight;
  final bool compactToolbar;

  @override
  State<ChartPage> createState() => _ChartPageState();
}

class _ChartPageState extends State<ChartPage> {
  late final BlocBase<GridState> _gridBloc = widget.sharedGridBloc ?? (GridBloc(
    view: widget.view,
    databaseController: widget.databaseController!,
    shrinkWrapped: widget.shrinkWrap,
  )..add(const GridEvent.initial()));

  late ChartViewSettings _settings;
  final Map<String, Map<String, Object?>> _cellValuesByRowId = {};
  int? _hoveredPoint;
  final Map<String, bool> _seriesVisibilityOverrides = {};
  final Map<String, bool> _groupVisibilityOverrides = {};
  bool _advancedControls = false;
  final Map<String, CellListener> _cellListeners = {};
  String? _loadSignature;
  int _loadGeneration = 0;
  bool _isLoadingChartData = false;
  bool _chartDataFailed = false;
  Set<String> _matchingRowIds = {};
  bool _isSavingSettings = false;
  GridState? _latestState;
  PageAccessLevelBloc? _accessBloc;

  bool get _canEdit {
    final access = _accessBloc;
    return mounted && widget.allowCardEdits && access != null && !access.isClosed &&
        access.state.isEditable && !access.state.isLoadingLockStatus;
  }

  Set<String> get _hiddenSeriesKeys => _effectiveHiddenKeys(
        _settings.hiddenSeriesKeys,
        _seriesVisibilityOverrides,
      );

  Set<String> get _hiddenGroupKeys => _effectiveHiddenKeys(
        _settings.hiddenGroupKeys,
        _groupVisibilityOverrides,
      );

  Set<String> _effectiveHiddenKeys(
    List<String> storedKeys,
    Map<String, bool> overrides,
  ) {
    final hidden = storedKeys.toSet();
    for (final entry in overrides.entries) {
      if (entry.value) {
        hidden.add(entry.key);
      } else {
        hidden.remove(entry.key);
      }
    }
    return hidden;
  }

  void _toggleSeriesVisibility(_ChartSeries series) {
    final key = series.colorKey;
    final hide = !_hiddenSeriesKeys.contains(key);
    _hoveredPoint = null;
    if (_canEdit) {
      final next = _hiddenSeriesKeys.toSet();
      if (hide) {
        next.add(key);
        if (next.length > databaseChartMaxHiddenSeries) {
          next.remove(next.first);
        }
      } else {
        next.remove(key);
      }
      _seriesVisibilityOverrides.remove(key);
      unawaited(_saveSettings(
        _settings.copyWith(
          hiddenSeriesKeys: next.take(databaseChartMaxHiddenSeries).toList(),
        ),
      ),);
      return;
    }
    setState(() => _seriesVisibilityOverrides[key] = hide);
  }

  void _toggleGroupVisibility(_ChartPoint point) {
    final key = point.categoryKey;
    final hide = !_hiddenGroupKeys.contains(key);
    _hoveredPoint = null;
    if (_canEdit) {
      final next = _hiddenGroupKeys.toSet();
      if (hide) {
        next.add(key);
        if (next.length > databaseChartMaxVisibleGroups) {
          next.remove(next.first);
        }
      } else {
        next.remove(key);
      }
      _groupVisibilityOverrides.remove(key);
      unawaited(_saveSettings(
        _settings.copyWith(hiddenGroupKeys: next.toList()),
      ),);
      return;
    }
    setState(() => _groupVisibilityOverrides[key] = hide);
  }
  Timer? _chartRefreshTimer;

  @override
  void initState() {
    super.initState();
    _settings = widget.cardSettings ?? ChartViewSettings.fromExtra(widget.view.extra);
    widget.databaseController?.computedFieldsRevision.addListener(_onComputedFieldsChanged);
    if (widget.sharedGridBloc != null) {
      _isLoadingChartData = true;
      // BlocConsumer does not deliver the already-current state to its listener.
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _onGridStateChanged(context, _gridBloc.state);
      });
    }
  }

  @override
  void didUpdateWidget(covariant ChartPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    final next = widget.cardSettings;
    if (next != null && (jsonEncode(next.toJson()) != jsonEncode(_settings.toJson()) ||
        !const SetEquality<String>().equals(widget.sourceComputedFieldIds, oldWidget.sourceComputedFieldIds)) &&
        !_isSavingSettings) {
      _seriesVisibilityOverrides.clear();
      _groupVisibilityOverrides.clear();
      _settings = next;
      _chartDataFailed = false;
      _loadGeneration++;
      _loadSignature = null;
      _isLoadingChartData = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _onGridStateChanged(context, _gridBloc.state);
      });
    }
  }

  @override
  void dispose() {
    widget.databaseController?.computedFieldsRevision.removeListener(_onComputedFieldsChanged);
    _chartRefreshTimer?.cancel();
    for (final listener in _cellListeners.values) {
      unawaited(listener.stop());
    }
    _cellListeners.clear();
    if (widget.sharedGridBloc == null) _gridBloc.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final chart = BlocConsumer<BlocBase<GridState>, GridState>(
        bloc: _gridBloc,
        listener: _onGridStateChanged,
        builder: (context, state) => state.loadingState.map(
          idle: (_) => const SizedBox.shrink(),
          loading: (_) => widget.shrinkWrap
              ? const SizedBox(height: 180, child: Center(child: CircularProgressIndicator.adaptive()))
              : const Center(child: CircularProgressIndicator.adaptive()),
          finish: (result) => result.successOrFail.fold(
            (_) => _buildChartView(context, state),
            (error) => Center(child: AppFlowyErrorPage(error: error)),
          ),
        ),
      );
    return widget.sharedGridBloc != null ? chart : BlocProvider(
      create: (_) => PageAccessLevelBloc(view: widget.view)
        ..add(PageAccessLevelEvent.initial()),
      child: chart,
    );
  }

  List<FieldInfo> _filterFields(List<FieldInfo> fields) =>
      fields.where((field) {
        final controller = widget.databaseController;
        final isComputed =
            (controller?.isFormulaField(field.id) ?? false) ||
            (controller?.isRollupField(field.id) ?? false) ||
            widget.sourceComputedFieldIds.contains(field.id);
        return isChartFieldSelectable(
          fieldType: field.fieldType,
          isComputed: isComputed,
          protectRichText:
              controller?.shouldProtectRichTextField(field.id) ?? false,
        );
      }).toList();

  void _onComputedFieldsChanged() {
    if (!mounted) return;
    final state = _latestState;
    if (state == null) return;
    _loadSignature = null;
    _onGridStateChanged(context, state);
  }

  Widget _buildChartView(BuildContext context, GridState state) {
    final groupFields = _groupFields(state.fields);
    final numberFields = state.fields
        .where((field) => field.fieldType == FieldType.Number)
        .toList();
    final isNumber = _settings.chartType == DatabaseChartType.number;
    final groupField = isNumber ? null : _effectiveGroupField(groupFields);
    final subgroupField = isNumber
        ? null
        : _effectiveSubgroupField(groupFields, groupField);
    final valueField = _effectiveValueField(numberFields);
    final access = context.watch<PageAccessLevelBloc>();
    _accessBloc = access;
    final editable = _canEdit && !_isSavingSettings;
    final metrics = _effectiveMetrics(numberFields);
    final baseSeries = _seriesDefinitions(valueField, metrics, numberFields);
    final subgroups = subgroupField == null
        ? const <_ChartSubgroup>[]
        : _subgroupCategories(state, subgroupField);
    final series = subgroupField == null
        ? baseSeries
        : _subgroupSeries(baseSeries, subgroupField, subgroups);
    final validFilters = _settings.filters.isValidFor(_filterFields(state.fields));
    final validFields = _hasConfiguredFields(groupFields, numberFields);
    final points = groupField == null || _isLoadingChartData ||
        _isSavingSettings || _chartDataFailed || !validFilters || !validFields
        ? const <_ChartPoint>[]
        : _buildPoints(
            context,
            state,
            groupField,
            subgroupField,
            series,
          );
    final configuredPlotHeight = widget.sharedGridBloc == null
        ? _settings.chartHeight.pixels
        : widget.plotHeight;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(padding: const EdgeInsetsDirectional.fromSTEB(12, 4, 8, 4),
          child: Row(children: [
            if (!widget.compactToolbar) Expanded(child: Text(widget.view.name,
              maxLines: 1, overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.titleSmall,),) else const Spacer(),
            IconButton(tooltip: 'databaseChartFilter.title'.tr(),
              onPressed: editable ? () => unawaited(_editFilters(_filterFields(state.fields))) : null,
              icon: Badge(isLabelVisible: _settings.filters.hasConditions,
                label: Text('${_settings.filters.ruleCount}'), child: const Icon(Icons.filter_list, size: 18),),),
            if (!isNumber)
              IconButton(
                tooltip: 'databaseChart.visibleGroups'.tr(),
                onPressed: points.isEmpty
                    ? null
                    : () => unawaited(_editVisibleGroups(points)),
                icon: const Icon(Icons.visibility_outlined, size: 18),
              ),
            IconButton(tooltip: 'databaseChart.settingsTitle'.tr(), icon: const Icon(Icons.tune, size: 18),
              onPressed: editable ? () => unawaited(_showChartSettings(groupFields, numberFields, groupField)) : null,),
            if (editable) IconButton(tooltip: 'databaseChart.advancedControls'.tr(),
              onPressed: () => setState(() => _advancedControls = !_advancedControls),
              icon: Icon(_advancedControls ? Icons.expand_less : Icons.expand_more, size: 18),),
          ],),),
        if (_advancedControls && editable) ...[
          _buildToolbar(groupFields, numberFields, groupField, valueField, editable: editable),
          if (_supportsMultipleSeries)
            _buildMetricControls(numberFields, valueField, metrics, editable),
        ],
        if (!validFields)
          widget.shrinkWrap
              ? SizedBox(height: 220, child: _buildInvalidFields(editable))
              : Expanded(child: _buildInvalidFields(editable))
        else if (!validFilters)
          widget.shrinkWrap
              ? SizedBox(height: 220, child: Center(child: Text('databaseChartFilter.invalid'.tr())))
              : Expanded(child: Center(child: Text('databaseChartFilter.invalid'.tr())))
        else if (_chartDataFailed)
          widget.shrinkWrap
              ? SizedBox(height: 220, child: _buildLoadError())
              : Expanded(child: _buildLoadError())
        else if (isNumber)
          widget.shrinkWrap
              ? SizedBox(height: 220, child: _buildNumber(context, state, valueField))
              : Expanded(child: _buildNumber(context, state, valueField))
        else if (groupField == null)
          _buildEmptyConfiguration(context, groupFields.isEmpty)
        else if (widget.shrinkWrap)
          SizedBox(height: configuredPlotHeight, child: _buildPlot(
            context,
            points,
            series,
            editable: editable,
            canReorderDonutCategories: groupField.fieldType != FieldType.DateTime,
          ),)
        else
          Expanded(
            child: LayoutBuilder(
              builder: (context, constraints) => Align(
                alignment: Alignment.topCenter,
                child: SizedBox(
                  height: math.min(
                    configuredPlotHeight,
                    constraints.maxHeight,
                  ).toDouble(),
                  child: _buildPlot(
                    context,
                    points,
                    series,
                    editable: editable,
                    canReorderDonutCategories:
                        groupField.fieldType != FieldType.DateTime,
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }

  Future<void> _showChartSettings(List<FieldInfo> groups, List<FieldInfo> numbers, FieldInfo? effectiveGroup) async {
    var draft = _settings;
    String? minText = draft.axisMin?.toString();
    String? maxText = draft.axisMax?.toString();
    var referenceText = draft.referenceLines.join(', ');
    var xAxisNameText = draft.xAxisName ?? '';
    var yAxisNameText = draft.yAxisName ?? '';
    String? rangeError;
    final next = await showDatabaseFeatureDialog<ChartViewSettings>(context: context,
      builder: (context) => StatefulBuilder(builder: (context, update) {
        final colors = Theme.of(context).colorScheme;
        Widget section(String title) => Padding(padding: const EdgeInsets.only(top: 14, bottom: 6),
          child: Text(title, style: TextStyle(color: colors.onSurfaceVariant, fontWeight: FontWeight.w600)),);
        Widget select<T>(String label, T value, List<DropdownMenuItem<T>> items, ValueChanged<T?> onChange) =>
          Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: DropdownButtonFormField<T>(
            value: value, isExpanded: true, decoration: InputDecoration(labelText: label, isDense: true), items: items, onChanged: onChange,),);
        final types = [(DatabaseChartType.bar, false, Icons.bar_chart, 'column'),
          (DatabaseChartType.bar, true, Icons.stacked_bar_chart, 'horizontalBar'),
          (DatabaseChartType.line, false, Icons.show_chart, 'line'),
          (DatabaseChartType.donut, false, Icons.donut_large, 'donut'),
          (DatabaseChartType.number, false, Icons.numbers, 'number'),];
        final groupId = groups.any((f) => f.id == draft.groupByFieldId) ? draft.groupByFieldId! : effectiveGroup?.id ?? '';
        final subgroupOptions =
            draft.chartType == DatabaseChartType.bar ||
                    draft.chartType == DatabaseChartType.line
                ? groups.where((field) =>
                    field.id != groupId && field.fieldType != FieldType.DateTime &&
                    (field.fieldType == FieldType.RichText ||
                        field.fieldType == FieldType.SingleSelect ||
                        field.fieldType == FieldType.MultiSelect ||
                        field.fieldType == FieldType.Checkbox ||
                        field.fieldType == FieldType.Number),).toList()
                : const <FieldInfo>[];
        final subgroupId = subgroupOptions
                .any((field) => field.id == draft.subgroupByFieldId)
            ? draft.subgroupByFieldId!
            : '';
        final valueId = numbers.any((f) => f.id == draft.valueFieldId) ? draft.valueFieldId! : '';
        final date = groups.any((f) => f.id == groupId && f.fieldType == FieldType.DateTime);
        final canUseCumulative = _canUseCumulativeSettings(
          draft,
          groups,
          numbers,
        );
        Future<void> pickDateRangeStart() async {
          final validPickerRange = draft.dateRangeValid;
          final selected = await showAppFlowyDatePicker(
            context: context,
            initialDate: draft.dateRangeStart ??
                draft.dateRangeEnd ??
                DateTime.now(),
            firstDate: DateTime(1900),
            lastDate: validPickerRange
                ? draft.dateRangeEnd ?? DateTime(2100, 12, 31)
                : DateTime(2100, 12, 31),
          );
          if (!context.mounted || selected == null) return;
          update(() => draft = draft.copyWith(dateRangeStart: selected));
        }

        Future<void> pickDateRangeEnd() async {
          final validPickerRange = draft.dateRangeValid;
          final selected = await showAppFlowyDatePicker(
            context: context,
            initialDate: draft.dateRangeEnd ??
                draft.dateRangeStart ??
                DateTime.now(),
            firstDate: validPickerRange
                ? draft.dateRangeStart ?? DateTime(1900)
                : DateTime(1900),
            lastDate: DateTime(2100, 12, 31),
          );
          if (!context.mounted || selected == null) return;
          update(() => draft = draft.copyWith(dateRangeEnd: selected));
        }

        return AlertDialog(title: Text('databaseChart.settingsTitle'.tr()), content: SizedBox(
          width: math.min(420, MediaQuery.sizeOf(context).width - 48).toDouble(),
          child: SingleChildScrollView(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            section('databaseChart.chartType'.tr()),
            Wrap(spacing: 6, runSpacing: 6, children: [for (final (type, horizontal, icon, name) in types)
              Tooltip(message: 'databaseChart.$name'.tr(), child: ChoiceChip(showCheckmark: false,
                label: Icon(icon, size: 20), selected: draft.chartType == type && (type != DatabaseChartType.bar || draft.horizontal == horizontal),
                onSelected: (_) => update(() => draft = draft.copyWith(chartType: type, horizontal: horizontal)),),),],),
            if (draft.chartType != DatabaseChartType.number) ...[
              section('databaseChart.xAxis'.tr()),
              if (groups.isNotEmpty) select<String>('databaseChart.chooseProperty'.tr(), groupId,
                [for (final field in groups) DropdownMenuItem(value: field.id, child: Text(field.name))],
                (id) {
                  if (id != null) {
                    update(() => draft = draft.copyWith(
                      groupByFieldId: id,
                      clearSubgroupByFieldId: draft.subgroupByFieldId == id,
                    ),);
                  }
                }),
              if (date) select<DatabaseChartDateBucket>('databaseChart.dateBucket'.tr(), draft.dateBucket,
                [for (final bucket in DatabaseChartDateBucket.values) DropdownMenuItem(value: bucket, child: Text('databaseChart.dateBucket_${bucket.name}'.tr()))],
                (v) { if (v != null) update(() => draft = draft.copyWith(dateBucket: v)); },),
              if (date &&
                  (draft.chartType == DatabaseChartType.bar ||
                      draft.chartType == DatabaseChartType.line)) ...[
                section('databaseChart.dateRange'.tr()),
                OutlinedButton(
                  onPressed: _canEdit ? pickDateRangeStart : null,
                  child: Row(
                    children: [
                      const Icon(Icons.calendar_today_outlined, size: 18),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          '${'databaseChart.dateRangeStart'.tr()}: '
                          '${draft.dateRangeStart == null ? 'databaseChart.anyDate'.tr() : formatAppFlowyDate(context, draft.dateRangeStart!)}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          textDirection: Directionality.of(context),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 6),
                OutlinedButton(
                  onPressed: _canEdit ? pickDateRangeEnd : null,
                  child: Row(
                    children: [
                      const Icon(Icons.calendar_today_outlined, size: 18),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          '${'databaseChart.dateRangeEnd'.tr()}: '
                          '${draft.dateRangeEnd == null ? 'databaseChart.anyDate'.tr() : formatAppFlowyDate(context, draft.dateRangeEnd!)}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          textDirection: Directionality.of(context),
                        ),
                      ),
                    ],
                  ),
                ),
                if (draft.dateRangeStart != null ||
                    draft.dateRangeEnd != null ||
                    !draft.dateRangeValid)
                  Align(
                    alignment: AlignmentDirectional.centerEnd,
                    child: TextButton.icon(
                      onPressed: _canEdit
                          ? () => update(() => draft = draft.copyWith(
                                clearDateRangeStart: true,
                                clearDateRangeEnd: true,
                              ),)
                          : null,
                      icon: const Icon(Icons.restart_alt),
                      label: Text('databaseChart.resetDateRange'.tr()),
                    ),
                  ),
                if (!draft.dateRangeValid)
                  Text(
                    'databaseChart.invalidDateRange'.tr(),
                    style: Theme.of(context)
                        .textTheme
                        .bodySmall
                        ?.copyWith(color: colors.error),
                  ),
                Padding(
                  padding: const EdgeInsetsDirectional.only(start: 4, top: 2),
                  child: Text(
                    'databaseChart.dateRangeHint'.tr(),
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: colors.onSurfaceVariant,
                        ),
                  ),
                ),
              ],
              if (!date) select<String>('databaseChart.sort'.tr(), draft.sort,
                [for (final mode in const ['manual', 'value_desc', 'value_asc', 'label_asc', 'label_desc'])
                  DropdownMenuItem(value: mode, child: Text('databaseChart.sort_$mode'.tr())),],
                (v) { if (v != null) update(() => draft = draft.copyWith(sort: v)); },),
              if (subgroupOptions.isNotEmpty) ...[
                select<String>(
                  'databaseChart.subgroupBy'.tr(),
                  subgroupId,
                  [
                    DropdownMenuItem(
                      value: '',
                      child: Text('databaseChart.noSubgroup'.tr()),
                    ),
                    for (final field in subgroupOptions)
                      DropdownMenuItem(
                        value: field.id,
                        child: Text(field.name),
                      ),
                  ],
                  (id) {
                    if (id != null) {
                      update(() => draft = draft.copyWith(
                            subgroupByFieldId: id,
                            clearSubgroupByFieldId: id.isEmpty,
                          ),);
                    }
                  },
                ),
                Padding(
                  padding: const EdgeInsetsDirectional.only(start: 4, top: 2),
                  child: Text(
                    'databaseChart.subgroupDescription'.tr(),
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: colors.onSurfaceVariant,
                        ),
                  ),
                ),
              ],
              SwitchListTile(contentPadding: EdgeInsets.zero, title: Text('databaseChart.omitZero'.tr()), value: draft.omitZero,
                onChanged: (v) => update(() => draft = draft.copyWith(omitZero: v)),),
            ],
            section('databaseChart.yAxis'.tr()),
            select<String>('databaseChart.chooseProperty'.tr(), valueId,
              [DropdownMenuItem(value: '', child: Text('databaseChart.countRecords'.tr())),
                for (final field in numbers) DropdownMenuItem(value: field.id, child: Text(field.name)),],
              (id) {
                if (id != null) {
                  update(() => draft = draft.copyWith(valueFieldId: id, clearValueFieldId: id.isEmpty,
                    additionalMetrics: draft.additionalMetrics.where((m) => m.fieldId != id).toList(),),);
                }
              }),
            if (valueId.isNotEmpty) select<DatabaseChartAggregation>('databaseChart.aggregation'.tr(), draft.aggregation,
              [for (final aggregation in DatabaseChartAggregation.values) DropdownMenuItem(value: aggregation, child: Text('databaseChart.aggregation_${aggregation.name}'.tr()))],
              (v) { if (v != null) update(() => draft = draft.copyWith(aggregation: v)); },),
            if (canUseCumulative)
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('databaseChart.cumulative'.tr()),
                subtitle: Text('databaseChart.cumulativeDescription'.tr()),
                value: draft.cumulative,
                onChanged: (value) => update(() => draft = draft.copyWith(
                  cumulative: value,
                  stacked: value ? false : draft.stacked,
                  stackedArea: value ? false : draft.stackedArea,
                ),),
              ),
            if (draft.chartType == DatabaseChartType.bar &&
                (draft.valueFieldId == null ? 1 : 1 + draft.additionalMetrics.length) > 1)
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('databaseChart.stacked'.tr()),
                subtitle: Text('databaseChart.stackedDescription'.tr()),
                value: draft.stacked,
                onChanged: (value) => update(() => draft = draft.copyWith(
                  stacked: value,
                  cumulative: value ? false : draft.cumulative,
                ),),
              ),
            if (draft.chartType == DatabaseChartType.line &&
                (draft.subgroupByFieldId != null ||
                    (draft.valueFieldId == null ? 1 : 1 + draft.additionalMetrics.length) > 1))
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('databaseChart.stackedArea'.tr()),
                subtitle: Text('databaseChart.stackedAreaDescription'.tr()),
                value: draft.stackedArea,
                onChanged: (value) => update(() => draft = draft.copyWith(
                  stackedArea: value,
                  cumulative: value ? false : draft.cumulative,
                ),),
              ),
            if (draft.chartType == DatabaseChartType.bar || draft.chartType == DatabaseChartType.line) ...[
              section('databaseChart.valueAxisRange'.tr()),
              TextFormField(initialValue: minText, keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
                decoration: InputDecoration(labelText: 'databaseChart.axisMinimum'.tr()), onChanged: (v) => minText = v,),
              const SizedBox(height: 8),
              TextFormField(initialValue: maxText, keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
                decoration: InputDecoration(labelText: 'databaseChart.axisMaximum'.tr()), onChanged: (v) => maxText = v,),
              section('databaseChart.referenceLines'.tr()),
              TextFormField(initialValue: referenceText, decoration: InputDecoration(labelText: 'databaseChart.referenceLinesHint'.tr()),
                onChanged: (v) => referenceText = v,),
              if (rangeError != null) Text(rangeError!, style: TextStyle(color: colors.error)),
            ],
            section('databaseChart.style'.tr()),
            if (draft.chartType != DatabaseChartType.number &&
                widget.sharedGridBloc == null)
              select<DatabaseChartHeight>(
                'databaseChart.chartHeight'.tr(),
                draft.chartHeight,
                [
                  for (final height in DatabaseChartHeight.values)
                    DropdownMenuItem(
                      value: height,
                      child: Text(
                        'databaseChart.chartHeight_${height.name}'.tr(),
                      ),
                    ),
                ],
                (value) {
                  if (value != null) {
                    update(() => draft = draft.copyWith(chartHeight: value));
                  }
                },
              ),
            if (draft.chartType == DatabaseChartType.bar ||
                draft.chartType == DatabaseChartType.line) ...[
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('databaseChart.gridLines'.tr()),
                value: draft.showGridLines,
                onChanged: (value) => update(() => draft = draft.copyWith(
                  showGridLines: value,
                ),),
              ),
              TextFormField(
                initialValue: xAxisNameText,
                decoration: InputDecoration(
                  labelText: 'databaseChart.xAxisName'.tr(),
                  helperText: 'databaseChart.axisNameHint'.tr(),
                ),
                onChanged: (value) => xAxisNameText = value,
              ),
              const SizedBox(height: 8),
              TextFormField(
                initialValue: yAxisNameText,
                decoration: InputDecoration(
                  labelText: 'databaseChart.yAxisName'.tr(),
                  helperText: 'databaseChart.axisNameHint'.tr(),
                ),
                onChanged: (value) => yAxisNameText = value,
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('databaseChart.dataLabels'.tr()),
                value: draft.showValues,
                onChanged: (value) => update(() => draft = draft.copyWith(
                  showValues: value,
                ),),
              ),
              if (draft.chartType == DatabaseChartType.line) ...[
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text('databaseChart.smoothLine'.tr()),
                  value: draft.smoothLine,
                  onChanged: (value) => update(() => draft = draft.copyWith(
                    smoothLine: value,
                  ),),
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text('databaseChart.gradientArea'.tr()),
                  value: draft.gradientArea,
                  onChanged: (value) => update(() => draft = draft.copyWith(
                    gradientArea: value,
                  ),),
                ),
              ],
            ],
            if (draft.chartType == DatabaseChartType.bar ||
                draft.chartType == DatabaseChartType.donut)
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('databaseChart.colorByValue'.tr()),
                subtitle: Text('databaseChart.colorByValueDescription'.tr()),
                value: draft.colorByValue,
                onChanged: (value) => update(() => draft = draft.copyWith(
                  colorByValue: value,
                ),),
              ),
            SwitchListTile(contentPadding: EdgeInsets.zero, title: Text('databaseChart.showLegend'.tr()), value: draft.showLegend,
              onChanged: (v) => update(() => draft = draft.copyWith(showLegend: v)),),
            if (draft.chartType == DatabaseChartType.donut) ...[
              select<DatabaseChartDonutDataLabelMode>(
                'databaseChart.dataLabels'.tr(),
                draft.donutDataLabelMode,
                [
                  for (final mode in DatabaseChartDonutDataLabelMode.values)
                    DropdownMenuItem(
                      value: mode,
                      child: Text(
                        'databaseChart.donutDataLabel_${mode.name}'.tr(),
                      ),
                    ),
                ],
                (value) {
                  if (value != null) {
                    update(() => draft = draft.copyWith(
                      donutDataLabelMode: value,
                    ),);
                  }
                },
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('databaseChart.showDonutTotalInCenter'.tr()),
                value: draft.showDonutTotalInCenter,
                onChanged: (value) => update(() => draft = draft.copyWith(
                  showDonutTotalInCenter: value,
                ),),
              ),
              select<DatabaseChartDonutHoleSize>('databaseChart.donutHoleSize'.tr(), draft.donutHoleSize,
                [for (final size in DatabaseChartDonutHoleSize.values) DropdownMenuItem(value: size, child: Text('databaseChart.donutHoleSize_${size.name}'.tr()))],
                (v) { if (v != null) update(() => draft = draft.copyWith(donutHoleSize: v)); },),
              select<DatabaseChartDonutPalette>('databaseChart.donutPalette'.tr(), draft.donutPalette,
                [for (final color in DatabaseChartDonutPalette.values) DropdownMenuItem(value: color, child: Text('databaseChart.donutPalette_${color.name}'.tr()))],
                (v) { if (v != null) update(() => draft = draft.copyWith(donutPalette: v)); },),
            ],
          ],),),), actions: [TextButton(onPressed: () => Navigator.pop(context), child: Text('databaseChart.cancel'.tr())),
            FilledButton(onPressed: () {
              double? parse(String? value) => double.tryParse(value?.trim() ?? '');
              final min = parse(minText), max = parse(maxText);
              final parts = referenceText.split(',').map((v) => v.trim()).where((v) => v.isNotEmpty).toList();
              final refs = parts.map(double.tryParse).toList();
              if ((minText?.trim().isNotEmpty == true && (min == null || !min.isFinite)) ||
                  (maxText?.trim().isNotEmpty == true && (max == null || !max.isFinite)) ||
                  (min != null && max != null && min >= max) || refs.length > 8 || refs.any((v) => v == null || !v.isFinite)) {
                update(() => rangeError = 'databaseChart.invalidAxisRange'.tr()); return;
              }
              if (!draft.dateRangeValid) {
                update(() => rangeError = 'databaseChart.invalidDateRange'.tr());
                return;
              }
              Navigator.pop(context, draft.copyWith(axisMin: min, axisMax: max, clearAxisMin: min == null,
                clearAxisMax: max == null,
                referenceLines: refs.whereType<double>().toList(),
                xAxisName: xAxisNameText.trim(),
                clearXAxisName: xAxisNameText.trim().isEmpty,
                yAxisName: yAxisNameText.trim(),
                clearYAxisName: yAxisNameText.trim().isEmpty,
              ),);
            }, child: Text('databaseChart.save'.tr()),),],);
      },),);
    if (next != null && mounted) await _saveSettings(next);
  }

  bool _hasConfiguredFields(List<FieldInfo> groups, List<FieldInfo> numbers) {
    final group = _settings.groupByFieldId;
    final value = _settings.valueFieldId;
    final groupField = groups.firstWhereOrNull((field) => field.id == group);
    final subgroup = _settings.subgroupByFieldId;
    return _settings.dateRangeValid &&
        (_settings.chartType == DatabaseChartType.number || group == null ||
            groups.any((field) => field.id == group)) &&
        (subgroup == null || !_supportsMultipleSeries ||
            (subgroup != group &&
                _subgroupFields(groups, groupField)
                    .any((field) => field.id == subgroup))) &&
        (value == null || numbers.any((field) => field.id == value)) &&
        (!_supportsMultipleSeries || _settings.additionalMetrics.every(
          (metric) => numbers.any((field) => field.id == metric.fieldId),));
  }

  Widget _buildInvalidFields(bool editable) => Center(child: Column(
    mainAxisSize: MainAxisSize.min,
    children: [
      Text(
        _settings.dateRangeValid
            ? 'databaseChartFilter.invalidFields'.tr()
            : 'databaseChart.invalidDateRange'.tr(),
        textAlign: TextAlign.center,
      ),
      if (editable)
        TextButton(
          onPressed: () => unawaited(
            _saveSettings(
              _settings.dateRangeValid
                  ? _settings.copyWith(
                      clearGroupByFieldId: true,
                      clearSubgroupByFieldId: true,
                      clearValueFieldId: true,
                      additionalMetrics: [],
                    )
                  : _settings.copyWith(
                      clearDateRangeStart: true,
                      clearDateRangeEnd: true,
                    ),
            ),
          ),
          child: Text(
            _settings.dateRangeValid
                ? 'databaseChartFilter.resetFields'.tr()
                : 'databaseChart.resetDateRange'.tr(),
          ),
        ),
    ],
  ),);

  Widget _buildToolbar(
    List<FieldInfo> groupFields,
    List<FieldInfo> numberFields,
    FieldInfo? groupField,
    FieldInfo? valueField, {
    required bool editable,
  }) {
    final subgroupField =
        _effectiveSubgroupField(groupFields, groupField);
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsetsDirectional.fromSTEB(16, 10, 16, 8),
      child: Row(
        children: [
          SizedBox(
            width: 155,
            child: DropdownButtonFormField<DatabaseChartType>(
              value: _settings.chartType,
              isExpanded: true,
              decoration: InputDecoration(
                labelText: 'databaseChart.chartType'.tr(),
                isDense: true,
                border: const OutlineInputBorder(),
              ),
              items: DatabaseChartType.values
                  .map(
                    (type) => DropdownMenuItem(
                      value: type,
                      child: Text(_chartTypeLabel(type)),
                    ),
                  )
                  .toList(),
              onChanged: editable
                  ? (type) {
                      if (type != null) {
                        unawaited(
                          _saveSettings(_settings.copyWith(chartType: type)),
                        );
                      }
                    }
                  : null,
            ),
          ),
          if (_settings.chartType == DatabaseChartType.donut) ...[
            const SizedBox(width: 10),
            SizedBox(
              width: 165,
              child: DropdownButtonFormField<DatabaseChartDonutHoleSize>(
                value: _settings.donutHoleSize,
                isExpanded: true,
                decoration: InputDecoration(
                  labelText: 'databaseChart.donutHoleSize'.tr(),
                  isDense: true,
                  border: const OutlineInputBorder(),
                ),
                items: [
                  for (final size in DatabaseChartDonutHoleSize.values)
                    DropdownMenuItem(
                      value: size,
                      child: Text('databaseChart.donutHoleSize_${size.name}'.tr()),
                    ),
                ],
                onChanged: editable
                    ? (size) {
                        if (size != null) {
                          unawaited(_saveSettings(
                            _settings.copyWith(donutHoleSize: size),
                          ),);
                        }
                      }
                    : null,
              ),
            ),
            const SizedBox(width: 10),
            SizedBox(
              width: 180,
              child: DropdownButtonFormField<DatabaseChartDonutPalette>(
                value: _settings.donutPalette,
                isExpanded: true,
                decoration: InputDecoration(
                  labelText: 'databaseChart.donutPalette'.tr(),
                  isDense: true,
                  border: const OutlineInputBorder(),
                ),
                items: [
                  for (final palette in DatabaseChartDonutPalette.values)
                    DropdownMenuItem(
                      value: palette,
                      child: Text(
                        'databaseChart.donutPalette_${palette.name}'.tr(),
                      ),
                    ),
                ],
                onChanged: editable
                    ? (palette) {
                        if (palette != null) {
                          unawaited(_saveSettings(
                            _settings.copyWith(donutPalette: palette),
                          ),);
                        }
                      }
                    : null,
              ),
            ),
          ],
          if (_settings.chartType != DatabaseChartType.number) ...[
            const SizedBox(width: 10),
            SizedBox(
              width: 190,
              child: DropdownButtonFormField<String>(
                value: groupField?.id,
                isExpanded: true,
                decoration: InputDecoration(
                  labelText: 'databaseChart.groupBy'.tr(),
                  isDense: true,
                  border: const OutlineInputBorder(),
                ),
                items: groupFields
                    .map(
                      (field) => DropdownMenuItem(
                        value: field.id,
                        child: Text(field.name, overflow: TextOverflow.ellipsis),
                      ),
                    )
                    .toList(),
                onChanged: editable
                    ? (fieldId) {
                        if (fieldId != null) {
                          unawaited(
                            _saveSettings(
                              _settings.copyWith(
                                groupByFieldId: fieldId,
                                clearSubgroupByFieldId:
                                    _settings.subgroupByFieldId == fieldId,
                              ),
                            ),
                          );
                        }
                      }
                    : null,
              ),
            ),
          ],
          if (_supportsMultipleSeries &&
              _subgroupFields(groupFields, groupField).isNotEmpty) ...[
            const SizedBox(width: 10),
            SizedBox(
              width: 190,
              child: DropdownButtonFormField<String>(
                value: subgroupField?.id ?? '',
                isExpanded: true,
                decoration: InputDecoration(
                  labelText: 'databaseChart.subgroupBy'.tr(),
                  isDense: true,
                  border: const OutlineInputBorder(),
                ),
                items: [
                  DropdownMenuItem(
                    value: '',
                    child: Text('databaseChart.noSubgroup'.tr()),
                  ),
                  for (final field in _subgroupFields(groupFields, groupField))
                    DropdownMenuItem(
                      value: field.id,
                      child: Text(
                        field.name,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
                onChanged: editable
                    ? (fieldId) {
                        if (fieldId != null) {
                          unawaited(_saveSettings(_settings.copyWith(
                            subgroupByFieldId: fieldId,
                            clearSubgroupByFieldId: fieldId.isEmpty,
                          ),),);
                        }
                      }
                    : null,
              ),
            ),
          ],
          if (groupField?.fieldType == FieldType.DateTime) ...[
            const SizedBox(width: 10),
            SizedBox(
              width: 145,
              child: DropdownButtonFormField<DatabaseChartDateBucket>(
                value: _settings.dateBucket,
                isExpanded: true,
                decoration: InputDecoration(
                  labelText: 'databaseChart.dateBucket'.tr(),
                  isDense: true,
                  border: const OutlineInputBorder(),
                ),
                items: [
                  for (final bucket in DatabaseChartDateBucket.values)
                    DropdownMenuItem(
                      value: bucket,
                      child: Text('databaseChart.dateBucket_${bucket.name}'.tr()),
                    ),
                ],
                onChanged: editable
                    ? (bucket) {
                        if (bucket != null) {
                          unawaited(_saveSettings(
                            _settings.copyWith(dateBucket: bucket),
                          ),);
                        }
                      }
                    : null,
              ),
            ),
          ],
          const SizedBox(width: 10),
          SizedBox(
            width: 190,
            child: DropdownButtonFormField<String>(
              value: valueField?.id ?? '',
              isExpanded: true,
              decoration: InputDecoration(
                labelText: 'databaseChart.value'.tr(),
                isDense: true,
                border: const OutlineInputBorder(),
              ),
              items: [
                DropdownMenuItem<String>(
                  value: '',
                  child: Text('databaseChart.countRecords'.tr()),
                ),
                ...numberFields.map(
                  (field) => DropdownMenuItem<String>(
                    value: field.id,
                    child: Text(
                      field.name,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ),
              ],
              onChanged: editable
                  ? (fieldId) {
                      if (fieldId == null) return;
                      unawaited(_saveSettings(_settings.copyWith(
                        clearValueFieldId: fieldId.isEmpty,
                        valueFieldId: fieldId.isEmpty ? null : fieldId,
                        additionalMetrics: _settings.additionalMetrics
                            .where((metric) => metric.fieldId != fieldId)
                            .toList(),
                      ),),);
                    }
                  : null,
            ),
          ),
          if (valueField != null) ...[
            const SizedBox(width: 10),
            SizedBox(
              width: 170,
              child: DropdownButtonFormField<DatabaseChartAggregation>(
                value: _settings.aggregation,
                isExpanded: true,
                decoration: InputDecoration(
                  labelText: 'databaseChart.aggregation'.tr(),
                  isDense: true,
                  border: const OutlineInputBorder(),
                ),
                items: [
                  for (final aggregation in DatabaseChartAggregation.values)
                    DropdownMenuItem(
                      value: aggregation,
                      child: Text(
                        'databaseChart.aggregation_${aggregation.name}'.tr(),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
                onChanged: editable
                    ? (aggregation) {
                        if (aggregation != null) {
                          unawaited(_saveSettings(
                            _settings.copyWith(aggregation: aggregation),
                          ),);
                        }
                      }
                    : null,
              ),
            ),
          ],
        ],
      ),
    );
  }

  bool get _supportsMultipleSeries =>
      _settings.chartType == DatabaseChartType.bar ||
      _settings.chartType == DatabaseChartType.line;

  List<ChartMetric> _effectiveMetrics(List<FieldInfo> fields) =>
      !_supportsMultipleSeries
          ? const []
          : _settings.additionalMetrics
          .where((metric) => metric.fieldId != _settings.valueFieldId &&
              fields.any((field) => field.id == metric.fieldId),)
          .take(3).toList();

  List<FieldInfo> _subgroupFields(
    List<FieldInfo> fields,
    FieldInfo? groupField,
  ) =>
      fields.where((field) =>
          field.id != groupField?.id &&
          field.fieldType != FieldType.DateTime &&
          (field.fieldType == FieldType.RichText ||
              field.fieldType == FieldType.SingleSelect ||
              field.fieldType == FieldType.MultiSelect ||
              field.fieldType == FieldType.Checkbox ||
              field.fieldType == FieldType.Number),).toList();

  FieldInfo? _effectiveSubgroupField(
    List<FieldInfo> fields,
    FieldInfo? groupField,
  ) {
    if (!_supportsMultipleSeries) return null;
    final selected = _subgroupFields(fields, groupField).firstWhereOrNull(
      (field) => field.id == _settings.subgroupByFieldId,
    );
    return selected;
  }

  List<_ChartSubgroup> _subgroupCategories(
    GridState state,
    FieldInfo subgroupField,
  ) {
    final labelsByIdentity = LinkedHashMap<String, String>();
    for (final row in _includedRows(state)) {
      final value = _cellValuesByRowId[row.rowId]?[subgroupField.id];
      for (final label in _categoryLabels(value, subgroupField.fieldType)) {
        final identity = _categoryColorIdentity(
          value,
          subgroupField.fieldType,
          label,
        );
        labelsByIdentity.putIfAbsent(identity, () => label);
      }
    }
    if (labelsByIdentity.length <= databaseChartMaxVisibleSubgroups) {
      return [
        for (final entry in labelsByIdentity.entries)
          _ChartSubgroup(entry.key, entry.value),
      ];
    }
    final visible = databaseChartMaxVisibleSubgroups - 1;
    return [
      for (final entry in labelsByIdentity.entries.take(visible))
        _ChartSubgroup(entry.key, entry.value),
      _ChartSubgroup('aggregate:other', 'databaseChart.other'.tr()),
    ];
  }

  List<_ChartSeries> _subgroupSeries(
    List<_ChartSeries> metrics,
    FieldInfo subgroupField,
    List<_ChartSubgroup> subgroups,
  ) => [
        for (final metric in metrics)
          for (final subgroup in subgroups)
            _ChartSeries(
              metric.fieldId,
              '${subgroup.label} · ${metric.label}',
              metric.aggregation,
              colorKey: chartSubgroupSeriesColorKey(
                metric.fieldId,
                subgroupField.id,
                subgroup.identity,
              ),
              subgroupIdentity: subgroup.identity,
            ),
      ];

  List<_ChartSeries> _seriesDefinitions(FieldInfo? primary, List<ChartMetric> metrics, List<FieldInfo> fields) => [
    _ChartSeries(primary?.id, primary == null
        ? 'databaseChart.countRecords'.tr() : primary.name,
        primary == null ? DatabaseChartAggregation.countValues : _settings.aggregation,
        colorKey: chartSeriesColorKey(primary?.id),),
    for (final metric in metrics)
      _ChartSeries(metric.fieldId, fields.firstWhere((field) => field.id == metric.fieldId).name,
        metric.aggregation, colorKey: chartSeriesColorKey(metric.fieldId),),
  ];

  bool _canUseCumulativeSettings(
    ChartViewSettings settings,
    List<FieldInfo> groupFields,
    List<FieldInfo> numberFields,
  ) {
    if (settings.chartType != DatabaseChartType.bar &&
        settings.chartType != DatabaseChartType.line) {
      return false;
    }
    final groupField = groupFields.firstWhereOrNull(
          (field) => field.id == settings.groupByFieldId,
        ) ??
        groupFields.firstWhereOrNull((field) => field.isPrimary) ??
        groupFields.firstOrNull;
    if (groupField == null ||
        (groupField.fieldType != FieldType.DateTime &&
            settings.sort != 'label_asc')) {
      return false;
    }
    final valueFieldId = settings.valueFieldId?.isNotEmpty == true
        ? settings.valueFieldId
        : null;
    if (valueFieldId != null &&
        !numberFields.any((field) => field.id == valueFieldId)) {
      return false;
    }
    final aggregations = <DatabaseChartAggregation>[
      valueFieldId == null
          ? DatabaseChartAggregation.countValues
          : settings.aggregation,
      for (final metric in settings.additionalMetrics.take(3))
        if (metric.fieldId != valueFieldId &&
            numberFields.any((field) => field.id == metric.fieldId))
          metric.aggregation,
    ];
    return aggregations.isNotEmpty &&
        aggregations.every(
          (aggregation) =>
              aggregation == DatabaseChartAggregation.sum ||
              aggregation == DatabaseChartAggregation.countValues,
        );
  }

  Widget _buildMetricControls(List<FieldInfo> fields, FieldInfo? primary,
      List<ChartMetric> metrics, bool editable,) {
    final available = fields.where((field) => field.id != primary?.id &&
        !metrics.any((metric) => metric.fieldId == field.id),).toList();
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsetsDirectional.fromSTEB(16, 0, 16, 8),
      child: Row(children: [
        for (final metric in metrics) ...[
          InputChip(
            label: Text(fields.firstWhere((field) => field.id == metric.fieldId).name),
            onDeleted: editable ? () => unawaited(_saveSettings(_settings.copyWith(
              additionalMetrics: metrics.where((item) => item.fieldId != metric.fieldId).toList(),
            ),),) : null,
          ),
          const SizedBox(width: 4),
          DropdownButton<DatabaseChartAggregation>(
            value: metric.aggregation,
            items: [for (final aggregation in DatabaseChartAggregation.values)
              DropdownMenuItem(value: aggregation,
                child: Text('databaseChart.aggregation_${aggregation.name}'.tr()),),
            ],
            onChanged: editable ? (aggregation) {
              if (aggregation == null) return;
              unawaited(_saveSettings(_settings.copyWith(additionalMetrics: [
                for (final item in metrics)
                  if (item.fieldId == metric.fieldId) ChartMetric(item.fieldId, aggregation) else item,
              ],),),);
            } : null,
          ),
          const SizedBox(width: 12),
        ],
        if (metrics.length < 3 && available.isNotEmpty && editable)
          PopupMenuButton<String>(
            tooltip: 'databaseChart.addMetric'.tr(),
            onSelected: (id) => unawaited(_saveSettings(_settings.copyWith(
              additionalMetrics: [...metrics, ChartMetric(id, DatabaseChartAggregation.sum)],
            ),),),
            itemBuilder: (_) => [for (final field in available)
              PopupMenuItem(value: field.id, child: Text(field.name)),
            ],
            child: Row(children: [const Icon(Icons.add, size: 18),
              Text('databaseChart.addMetric'.tr()),],),
          ),
      ],),
    );
  }

  Widget _buildLoadError() => Center(child: Column(
    mainAxisSize: MainAxisSize.min,
    children: [Text('databaseChart.loadFailed'.tr()),
      TextButton(onPressed: () {
        final state = _latestState;
        if (state != null) { _loadSignature = null; _loadChartData(state); }
      }, child: Text('databaseChart.retry'.tr()),),
    ],
  ),);

  Future<void> _editFilters(List<FieldInfo> fields) async {
    final before = jsonEncode(_settings.filters.toJson());
    final result = await showDatabaseFeatureDialog<ChartFilterSettings>(context: context,
      builder: (_) => ChartFilterDialog(fields: fields, initial: _settings.filters),);
    if (!_canEdit || result == null || _isSavingSettings ||
        before != jsonEncode(_settings.filters.toJson())) {
      return;
    }
    if (!result.isValidFor(_filterFields(_gridBloc.state.fields))) return;
    await _saveSettings(_settings.copyWith(filters: result));
  }

  Future<void> _editVisibleGroups(List<_ChartPoint> points) async {
    final initialSettings = _settings;
    final initialGeneration = _loadGeneration;
    final hidden = _hiddenGroupKeys.toSet();
    final result = await showDatabaseFeatureDialog<Set<String>>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, update) => AlertDialog(
          title: Text('databaseChart.visibleGroups'.tr()),
          content: SizedBox(
            width: math.min(420, MediaQuery.sizeOf(context).width - 48)
                .toDouble(),
            height: math.min(480, MediaQuery.sizeOf(context).height * .55)
                .toDouble(),
            child: ListView.builder(
              itemCount: points.length,
              itemBuilder: (context, index) {
                final point = points[index];
                final visible = !hidden.contains(point.categoryKey);
                return CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                    point.label,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  value: visible,
                  onChanged: (value) => update(() {
                    if (value == true) {
                      hidden.remove(point.categoryKey);
                    } else {
                      hidden.add(point.categoryKey);
                    }
                  }),
                );
              },
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: Text('databaseChart.cancel'.tr()),
            ),
            TextButton(
              onPressed: () => Navigator.pop(
                context,
                Set<String>.unmodifiable(hidden),
              ),
              child: Text('databaseChart.save'.tr()),
            ),
          ],
        ),
      ),
    );
    if (!mounted || result == null || _isSavingSettings ||
        initialGeneration != _loadGeneration ||
        jsonEncode(initialSettings.toJson()) != jsonEncode(_settings.toJson())) {
      return;
    }
    _hoveredPoint = null;
    if (_canEdit) {
      await _saveSettings(
        _settings.copyWith(hiddenGroupKeys: result.toList()),
      );
      return;
    }
    setState(() {
      for (final point in points) {
        _groupVisibilityOverrides[point.categoryKey] =
            result.contains(point.categoryKey);
      }
    });
  }

  Iterable<RowInfo> _includedRows(GridState state) => !_settings.filters.hasConditions
      ? state.rowInfos : state.rowInfos.where((row) => _matchingRowIds.contains(row.rowId));

  Widget _buildNumber(
    BuildContext context,
    GridState state,
    FieldInfo? valueField,
  ) {
    final accumulator = _ChartAccumulator();
    if (valueField == null) {
      for (final _ in _includedRows(state)) {
        accumulator.add(1);
      }
    } else {
      for (final row in _includedRows(state)) {
        final metric = _parseNumber(
          _cellValuesByRowId[row.rowId]?[valueField.id],
        );
        if (metric != null) accumulator.add(metric);
      }
    }
    final aggregation = valueField == null
        ? DatabaseChartAggregation.countValues
        : _settings.aggregation;
    final value = accumulator.value(aggregation);
    final numberFormat = NumberFormat.decimalPattern(
      Localizations.localeOf(context).toString(),
    );
    final label = valueField == null
        ? 'databaseChart.countRecords'.tr()
        : '${'databaseChart.aggregation_${aggregation.name}'.tr()} · ${valueField.name}';
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(label, textAlign: TextAlign.center),
            const SizedBox(height: 12),
            if (_isLoadingChartData || _isSavingSettings)
              const CircularProgressIndicator.adaptive()
            else
              FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  value == null ? '—' : numberFormat.format(value),
                  style: Theme.of(context).textTheme.displayMedium,
                  textAlign: TextAlign.center,
                ),
              ),
            if (valueField != null &&
                !_isLoadingChartData &&
                !_isSavingSettings &&
                accumulator.count == 0)
              Text('databaseChart.empty'.tr(), textAlign: TextAlign.center),
          ],
        ),
      ),
    );
  }

  Widget _buildEmptyConfiguration(BuildContext context, bool hasNoFields) {
    final child = Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Text(
          hasNoFields
              ? 'databaseChart.addGroupField'.tr()
              : 'databaseChart.chooseGroupField'.tr(),
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                color: Theme.of(context).hintColor,
              ),
        ),
      ),
    );
    if (widget.shrinkWrap) {
      return SizedBox(height: 220, child: child);
    }
    return Expanded(child: child);
  }

  Widget _buildPlot(
    BuildContext context,
    List<_ChartPoint> points,
    List<_ChartSeries> series, {
    required bool editable,
    required bool canReorderDonutCategories,
  }) {
    if (_isLoadingChartData || _isSavingSettings) {
      return const Center(child: CircularProgressIndicator.adaptive());
    }
    if (points.isEmpty) {
      return Center(child: Text('databaseChart.empty'.tr()));
    }

    final donutIncompatible = _settings.chartType == DatabaseChartType.donut &&
        (series.first.aggregation != DatabaseChartAggregation.sum &&
            series.first.aggregation != DatabaseChartAggregation.countValues ||
            points.any((point) => (point.values.first ?? 0) < 0) ||
            !points.any((point) => (point.values.first ?? 0) > 0));
    final chartType =
        donutIncompatible ? DatabaseChartType.bar : _settings.chartType;
    final visibleSeriesIndexes = [
      for (var index = 0; index < series.length; index++)
        if (chartType == DatabaseChartType.donut ||
            !_hiddenSeriesKeys.contains(series[index].colorKey))
          index,
    ];
    final visibleDonutPointIndexes = [
      for (var index = 0; index < points.length; index++)
        if (chartType != DatabaseChartType.donut ||
            !_hiddenGroupKeys.contains(points[index].categoryKey))
          index,
    ];
    final visiblePlotPoints = chartType == DatabaseChartType.donut
        ? points
        : [
            for (var index = 0; index < points.length; index++)
              if (!_hiddenGroupKeys.contains(points[index].categoryKey))
                points[index],
          ];
    final hasVisibleData = chartType == DatabaseChartType.donut
        ? visibleDonutPointIndexes.isNotEmpty
        : visiblePlotPoints.isNotEmpty && visibleSeriesIndexes.isNotEmpty;
    final colorScheme = Theme.of(context).colorScheme;
    final colors = _chartColors(
      colorScheme,
      donutPalette: chartType == DatabaseChartType.donut
          ? _settings.donutPalette
          : DatabaseChartDonutPalette.primary,
    );
    final valueRange = _chartPointValueRange(points);
    final resolvedDonutCategoryColors = _resolveDonutCategoryColors(
      context,
      colorScheme,
      points,
      chartType,
      palette: colors,
      valueRange: valueRange,
      shadeColor: colorScheme.shadow,
    );
    final resolvedSeriesColors = _resolveChartSeriesColors(
      context,
      series,
      chartType,
    );
    final seriesPalette = [
      for (final item in series) resolvedSeriesColors[item.colorKey],
    ];
    final numberFormat = NumberFormat.decimalPattern(
      Localizations.localeOf(context).toString(),
    );
    final percentFormat = NumberFormat.percentPattern(
      Localizations.localeOf(context).toString(),
    )..maximumFractionDigits = 1;
    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(20, 8, 20, 20),
      child: Column(
        children: [
          if (donutIncompatible && points.isNotEmpty)
            Text(
              'databaseChart.donutIncompatible'.tr(),
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodySmall,
            ),
          Expanded(
            child: !hasVisibleData
                ? Center(
                    child: Text(
                      (chartType == DatabaseChartType.donut ||
                              visiblePlotPoints.isEmpty
                          ? 'databaseChart.noVisibleGroups'
                          : 'databaseChart.noVisibleSeries')
                          .tr(),
                    ),
                  )
                : LayoutBuilder(
              builder: (context, constraints) {
                final size = Size(constraints.maxWidth, constraints.maxHeight);
                final painter = _DatabaseChartPainter(
                  points: visiblePlotPoints,
                  seriesCount: series.length,
                  visibleSeriesIndexes: visibleSeriesIndexes,
                  visibleDonutPointIndexes: visibleDonutPointIndexes,
                  chartType: chartType,
                  donutHoleSize: _settings.donutHoleSize,
                  colorByValue: _settings.colorByValue &&
                      chartType == DatabaseChartType.bar,
                  valueRange: valueRange,
                  valueShadeColor: colorScheme.shadow,
                  donutCategoryColors: resolvedDonutCategoryColors,
                  seriesColors: seriesPalette,
                  donutDataLabelMode: _settings.donutDataLabelMode,
                  colors: colors,
                  gridColor: Theme.of(context).dividerColor,
                  labelColor: Theme.of(context).hintColor,
                  donutLabelColor: Theme.of(context).colorScheme.onSurface,
                  surfaceColor: Theme.of(context).colorScheme.surface,
                  textDirection: Directionality.of(context),
                  labelFontFamily: Theme.of(context).textTheme.bodySmall?.fontFamily,
                  formatValue: numberFormat.format,
                  formatPercent: percentFormat.format,
                  highlighted: _hoveredPoint,
                  horizontal: _settings.horizontal && chartType == DatabaseChartType.bar,
                  stacked: _settings.stacked && chartType == DatabaseChartType.bar,
                  axisMin: _settings.axisMin, axisMax: _settings.axisMax,
                  xAxisName: _settings.xAxisName,
                  yAxisName: _settings.yAxisName,
                  showGridLines: _settings.showGridLines,
                  smoothLine: _settings.smoothLine,
                  gradientArea: _settings.gradientArea,
                  stackedArea: _settings.stackedArea &&
                      chartType == DatabaseChartType.line,
                  referenceLines: _settings.referenceLines, showValues: _settings.showValues,
                  showDonutTotalInCenter: _settings.showDonutTotalInCenter,
                );
                final index = _hoveredPoint;
                final selected = index != null &&
                        index >= 0 &&
                        index < visiblePlotPoints.length
                    ? visiblePlotPoints[index]
                    : null;
                return MouseRegion(
                  cursor: selected == null || selected.rowIds.isEmpty
                      ? SystemMouseCursors.basic
                      : SystemMouseCursors.click,
                  onHover: (event) {
                    final hit = painter.categoryAt(event.localPosition, size);
                    if (hit != _hoveredPoint) setState(() => _hoveredPoint = hit);
                  },
                  onExit: (_) { if (_hoveredPoint != null) setState(() => _hoveredPoint = null); },
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTapUp: (event) {
                      final hit = painter.categoryAt(event.localPosition, size);
                      if (hit != null &&
                          visiblePlotPoints[hit].rowIds.isNotEmpty) {
                        unawaited(_showPointRows(visiblePlotPoints[hit]));
                      }
                    },
                    child: Stack(children: [
                      Positioned.fill(child: CustomPaint(painter: painter)),
                      if (selected != null)
                        PositionedDirectional(top: 6, end: 6, child: IgnorePointer(
                          child: Material(
                            elevation: 3, borderRadius: BorderRadius.circular(8),
                            color: Theme.of(context).colorScheme.surface,
                            child: Padding(padding: const EdgeInsets.all(10),
                              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Text(selected.label, style: Theme.of(context).textTheme.titleSmall),
                                for (final i in visibleSeriesIndexes)
                                  Text('${series[i].label}: ${selected.values[i] == null ? '—' : numberFormat.format(selected.values[i]!)}'),
                                const Divider(height: 12),
                                Text(
                                  selected.rowIds.isEmpty
                                      ? 'databaseChart.noRowsInInterval'.tr()
                                      : 'databaseChart.clickToViewRows'.tr(),
                                  style: Theme.of(context).textTheme.bodySmall,
                                ),
                              ],),
                            ),
                          ),
                        ),),
                    ],),
                  ),
                );
              },
            ),
          ),
          if (_settings.showLegend) const SizedBox(height: 12),
          if (_settings.showLegend) ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 125),
            child: SingleChildScrollView(child: _buildLegend(
              context,
              points,
              colors,
              series,
              chartType,
              editable: editable,
              canReorderDonutCategories: canReorderDonutCategories,
              resolvedDonutCategoryColors: resolvedDonutCategoryColors,
              resolvedSeriesColors: resolvedSeriesColors,
              visibleDonutPointIndexes: visibleDonutPointIndexes,
            ),),
          ),
        ],
      ),
    );
  }

  Future<void> _showPointRows(_ChartPoint point) async {
    final generation = _loadGeneration;
    final authorize = widget.authorizeRead ?? () => RustPageAccessLevelRepositoryImpl().canReadPage(widget.view.id);
    if (!await authorize()) return;
    if (!mounted || generation != _loadGeneration || _isLoadingChartData) return;
    final state = _gridBloc.state;
    final rows = state.rowInfos.where((row) => point.rowIds.contains(row.rowId)).toList();
    final chartFieldIds = _filterFields(state.fields).map((field) => field.id).toSet();
    final readPool = widget.readPool ?? ChartReadPool(maxConcurrent: 8);
    final fields = state.fields.where((field) =>
      (field.visibility == FieldVisibility.AlwaysShown ||
          field.visibility == FieldVisibility.HideWhenEmpty) &&
      chartFieldIds.contains(field.id),).toList();
    await showDatabaseFeatureDialog<void>(context: context, builder: (context) =>
      StreamBuilder<GridState>(stream: _gridBloc.stream, initialData: state,
        builder: (context, snapshot) {
          if (snapshot.data != state || !mounted || generation != _loadGeneration) {
            return AlertDialog(title: Text('databaseChart.dataChangedTitle'.tr()),
              content: Text('databaseChart.dataChangedMessage'.tr()),
              actions: [TextButton(onPressed: () => Navigator.pop(context), child: Text('databaseChart.close'.tr()))],);
          }
          return _ChartRowsDialog(title: point.label, count: rows.length, fields: fields,
        rows: rows, read: (row, field) async {
          if (!mounted || generation != _loadGeneration) throw StateError('databaseChart.dataChangedTitle'.tr());
          final value = await readPool.run(() async {
            if (!mounted || generation != _loadGeneration) {
              throw StateError('databaseChart.dataChangedTitle'.tr());
            }
            if (!await authorize()) {
              throw StateError('databaseChart.accessDenied'.tr());
            }
            final cached = _cellValuesByRowId[row.rowId];
            final loaded = cached != null && cached.containsKey(field.id)
                ? cached[field.id]
                : await _loadCell(row, field);
            if (!mounted || generation != _loadGeneration) {
              throw StateError('databaseChart.dataChangedTitle'.tr());
            }
            return loaded;
          });
          if (!mounted || generation != _loadGeneration) throw StateError('databaseChart.dataChangedTitle'.tr());
          return _formatDrilldownValue(context, field, value);
        },);
        },),);
  }

  String _formatDrilldownValue(
    BuildContext context,
    FieldInfo field,
    Object? value,
  ) {
    if (value == null) return '—';
    final parsedNumber = field.fieldType == FieldType.Number
        ? parseChartNumber(value)
        : null;
    return switch (field.fieldType) {
      FieldType.RichText || FieldType.URL => value.toString(),
      FieldType.Number => parsedNumber == null
          ? value.toString()
          : NumberFormat.decimalPattern(
              Localizations.localeOf(context).toString(),
            ).format(parsedNumber),
      FieldType.SingleSelect || FieldType.MultiSelect =>
        value is SelectOptionCellDataPB
            ? value.selectOptions.map((option) => option.name).join(', ')
            : '—',
      FieldType.Checkbox => value is CheckboxCellDataPB
          ? (value.isChecked
              ? 'databaseChart.checked'.tr()
              : 'databaseChart.unchecked'.tr())
          : '—',
      FieldType.DateTime => value is DateCellDataPB && value.hasTimestamp()
          ? formatAppFlowyDate(
              context,
              DateTime.fromMillisecondsSinceEpoch(
                value.timestamp.toInt() * 1000,
              ),
            )
          : '—',
      _ => value.toString(),
    };
  }

  Widget _buildLegend(
    BuildContext context,
    List<_ChartPoint> points,
    List<Color> colors,
    List<_ChartSeries> series,
    DatabaseChartType chartType, {
    required bool editable,
    required bool canReorderDonutCategories,
    required Map<String, Color> resolvedDonutCategoryColors,
    required Map<String, Color> resolvedSeriesColors,
    required List<int> visibleDonutPointIndexes,
  }) {
    final tokens = AppFlowyTheme.of(context);
    final numberFormat = NumberFormat.decimalPattern(
      Localizations.localeOf(context).toString(),
    );
    final donutTotal = chartType == DatabaseChartType.donut
        ? chartDonutTotal([
            for (final index in visibleDonutPointIndexes)
              points[index].values.first,
          ])
        : null;
    final percentFormat = donutTotal == null
        ? null
        : (NumberFormat.percentPattern(
            Localizations.localeOf(context).toString(),
          )..maximumFractionDigits = 1);
    String pointValueLabel(_ChartPoint point) {
      final value = point.values.first;
      final formattedValue = value == null ? '—' : numberFormat.format(value);
      final share = donutTotal == null ||
              (chartType == DatabaseChartType.donut &&
                  _hiddenGroupKeys.contains(point.categoryKey))
          ? null
          : chartDonutShare(value, donutTotal);
      final formattedShare = share == null || percentFormat == null
          ? ''
          : ' (${percentFormat.format(share)})';
      return '${point.label}: $formattedValue$formattedShare';
    }
    Widget legendToggleLabel({
      required String label,
      required bool selected,
      required String semanticLabel,
      required VoidCallback onTap,
    }) =>
        Semantics(
          button: true,
          selected: selected,
          label: semanticLabel,
          onTap: onTap,
          child: ExcludeSemantics(
            child: Tooltip(
              message: semanticLabel,
              child: InkWell(
                onTap: onTap,
                borderRadius:
                    BorderRadius.circular(tokens.borderRadius.xs),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 44),
                  child: Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: Text(
                      label,
                      overflow: TextOverflow.ellipsis,
                      maxLines: 1,
                      style: Theme.of(context)
                          .textTheme
                          .labelMedium
                          ?.copyWith(
                            decoration: selected
                                ? null
                                : TextDecoration.lineThrough,
                          ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
    Widget categoryColorIndicator(int index) {
      final point = points[index];
      final automaticColor =
          colors[(point.colorIndex ?? index) % colors.length];
      if (chartType != DatabaseChartType.donut) {
        final seriesOverride =
            chartType == DatabaseChartType.line || series.length == 1
                ? resolvedSeriesColors[series.first.colorKey]
                : null;
        return Icon(
          Icons.circle,
          size: 12,
          color: seriesOverride ??
              (chartType == DatabaseChartType.line ? colors.first : automaticColor),
        );
      }

      final selectedColor = _settings.donutCategoryColors[point.categoryKey] ??
          DatabaseChartDonutCategoryColor.automatic;
      final visibleColor =
          resolvedDonutCategoryColors[point.categoryKey] ?? automaticColor;
      if (!editable) {
        return Semantics(
          label: 'databaseChart.donutCategoryColorDescription'
              .tr(args: [point.label]),
          child: SizedBox.square(
            dimension: 44,
            child: Center(
              child: Icon(Icons.circle, size: 12, color: visibleColor),
            ),
          ),
        );
      }
      return _DonutCategoryColorPicker(
        categoryLabel: point.label,
        selectedColor: selectedColor,
        automaticColor: automaticColor,
        visibleColor: visibleColor,
        onSelected: (color) => unawaited(
          _setDonutCategoryColor(points, index, color),
        ),
      );
    }
    Widget seriesColorIndicator(int index) {
      final item = series[index];
      final automaticColor = colors[index % colors.length];
      final selectedCustomColor =
          _settings.customSeriesColors[item.colorKey];
      final selectedColor = selectedCustomColor == null
          ? _settings.seriesColors[item.colorKey] ??
              DatabaseChartSeriesColor.automatic
          : null;
      final visibleColor =
          resolvedSeriesColors[item.colorKey] ?? automaticColor;
      if (!editable) {
        return Semantics(
          label: 'databaseChart.seriesColorDescription'
              .tr(args: [item.label]),
          child: SizedBox.square(
            dimension: 44,
            child: Center(
              child: Icon(Icons.square_rounded, size: 12, color: visibleColor),
            ),
          ),
        );
      }
      return _ChartSeriesColorPicker(
        seriesLabel: item.label,
        selectedColor: selectedColor,
        selectedCustomColor: selectedCustomColor,
        automaticColor: automaticColor,
        visibleColor: visibleColor,
        colorByValue: _settings.colorByValue &&
            chartType == DatabaseChartType.bar,
        onSelected: (color) => unawaited(
          _setChartSeriesColor(series, index, color),
        ),
        onCustomSelected: (color) => unawaited(
          _setChartSeriesCustomColor(series, index, color),
        ),
      );
    }
    Widget seriesLegendItem(int index) {
      final item = series[index];
      final visible = !_hiddenSeriesKeys.contains(item.colorKey);
      final label = item.fieldId == null
          ? item.label
          : '${item.label} · ${'databaseChart.aggregation_${item.aggregation.name}'.tr()}';
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Opacity(
            opacity: visible ? 1 : .4,
            child: seriesColorIndicator(index),
          ),
          SizedBox(width: tokens.spacing.xs),
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 220),
            child: legendToggleLabel(
              label: label,
              selected: visible,
              semanticLabel: 'databaseChart.toggleSeries'
                  .tr(args: [item.label]),
              onTap: () => _toggleSeriesVisibility(item),
            ),
          ),
        ],
      );
    }
    Widget groupLegendItem(_ChartPoint point) {
      final visible = !_hiddenGroupKeys.contains(point.categoryKey);
      final label = series.length == 1
          ? pointValueLabel(point)
          : point.label;
      final semanticLabel =
          'databaseChart.toggleCategory'.tr(args: [point.label]);
      return Opacity(
        opacity: visible ? 1 : .4,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 240),
          child: Semantics(
            button: true,
            selected: visible,
            label: semanticLabel,
            onTap: () => _toggleGroupVisibility(point),
            child: ExcludeSemantics(
              child: Tooltip(
                message: semanticLabel,
                child: InkWell(
                  onTap: () => _toggleGroupVisibility(point),
                  borderRadius:
                      BorderRadius.circular(tokens.borderRadius.xs),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(minHeight: 44),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          visible
                              ? Icons.visibility_outlined
                              : Icons.visibility_off_outlined,
                          size: 16,
                          color: Theme.of(context)
                              .colorScheme
                              .onSurfaceVariant,
                        ),
                        SizedBox(width: tokens.spacing.xs),
                        Flexible(
                          child: Text(
                            label,
                            overflow: TextOverflow.ellipsis,
                            maxLines: 1,
                            style: Theme.of(context)
                                .textTheme
                                .labelMedium
                                ?.copyWith(
                                  decoration: visible
                                      ? null
                                      : TextDecoration.lineThrough,
                                ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    }
    final categoryLabels = points.map((point) => point.label).toSet();
    if (chartType == DatabaseChartType.donut) {
      final canReorder = canReorderDonutCategories &&
          categoryLabels.length == points.length;
      return Column(
        children: [
          for (var index = 0; index < points.length; index++)
            Builder(
              builder: (context) {
                final point = points[index];
                final visible =
                    !_hiddenGroupKeys.contains(point.categoryKey);
                return Row(
                  children: [
                    Opacity(
                      opacity: visible ? 1 : .4,
                      child: categoryColorIndicator(index),
                    ),
                    SizedBox(width: tokens.spacing.s),
                    Expanded(
                      child: legendToggleLabel(
                        label: pointValueLabel(point),
                        selected: visible,
                        semanticLabel: 'databaseChart.toggleCategory'
                            .tr(args: [point.label]),
                        onTap: () => _toggleGroupVisibility(point),
                      ),
                    ),
                    if (editable && canReorder) ...[
                      IconButton(
                        tooltip: 'databaseChart.moveSectionUp'.tr(),
                        onPressed: index == 0 || _isSavingSettings
                            ? null
                            : () => unawaited(
                                  _moveDonutCategory(points, index, index - 1),
                                ),
                        constraints: const BoxConstraints(
                          minWidth: 44,
                          minHeight: 44,
                        ),
                        padding: EdgeInsets.zero,
                        icon: const Icon(Icons.keyboard_arrow_up),
                      ),
                      IconButton(
                        tooltip: 'databaseChart.moveSectionDown'.tr(),
                        onPressed: index == points.length - 1 ||
                                _isSavingSettings
                            ? null
                            : () => unawaited(
                                  _moveDonutCategory(points, index, index + 1),
                                ),
                        constraints: const BoxConstraints(
                          minWidth: 44,
                          minHeight: 44,
                        ),
                        padding: EdgeInsets.zero,
                        icon: const Icon(Icons.keyboard_arrow_down),
                      ),
                    ],
                  ],
                );
              },
            ),
        ],
      );
    }
    if (chartType == DatabaseChartType.bar ||
        chartType == DatabaseChartType.line) {
      return Column(children: [
        Wrap(spacing: 16, runSpacing: 8, children: [
          for (var index = 0; index < series.length; index++)
            seriesLegendItem(index),
        ],),
        if (points.isNotEmpty) ...[
          const SizedBox(height: 6),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: Text(
              'databaseChart.visibleGroups'.tr(),
              style: Theme.of(context).textTheme.labelSmall?.copyWith(
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
            ),
          ),
          Wrap(
            spacing: 12,
            runSpacing: 4,
            alignment: WrapAlignment.center,
            children: [for (final point in points) groupLegendItem(point)],
          ),
        ],
      ],);
    }
    return Wrap(
      spacing: 16,
      runSpacing: 8,
      alignment: WrapAlignment.center,
      children: [
        for (var index = 0; index < points.length; index++)
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 220),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                categoryColorIndicator(index),
                const SizedBox(width: 6),
                Flexible(
                  child: Text(
                    pointValueLabel(points[index]),
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.labelMedium,
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }

  List<FieldInfo> _groupFields(List<FieldInfo> fields) => _filterFields(fields)
      .where(
        (field) =>
            field.fieldType == FieldType.RichText ||
            field.fieldType == FieldType.SingleSelect ||
            field.fieldType == FieldType.MultiSelect ||
            field.fieldType == FieldType.Checkbox ||
            field.fieldType == FieldType.Number ||
            field.fieldType == FieldType.DateTime,
      )
      .toList();

  FieldInfo? _effectiveGroupField(List<FieldInfo> fields) {
    final selected = fields.firstWhereOrNull(
      (field) => field.id == _settings.groupByFieldId,
    );
    if (selected != null) return selected;
    return fields.firstWhereOrNull((field) => field.isPrimary) ??
        fields.firstOrNull;
  }

  FieldInfo? _effectiveValueField(List<FieldInfo> fields) {
    if (_settings.valueFieldId == null) return null;
    return fields.firstWhereOrNull(
      (field) => field.id == _settings.valueFieldId,
    );
  }

  List<_ChartPoint> _buildPoints(
    BuildContext context,
    GridState state,
    FieldInfo groupField,
    FieldInfo? subgroupField,
    List<_ChartSeries> series,
  ) {
    final totals = <String, List<_ChartAccumulator>>{};
    final members = <String, Set<String>>{};
    final dateOrder = <String, int>{};
    final dateStarts = <String, DateTime>{};
    final categoryColorIdentities = <String, String>{};
    final isDate = groupField.fieldType == FieldType.DateTime;
    final appliesDateRange = isDate &&
        (_settings.chartType == DatabaseChartType.bar ||
            _settings.chartType == DatabaseChartType.line);
    final availableSubgroups = series
        .map((item) => item.subgroupIdentity)
        .whereType<String>()
        .toSet();
    final hasOtherSubgroup = availableSubgroups.contains('aggregate:other');
    for (final row in _includedRows(state)) {
      final values = _cellValuesByRowId[row.rowId];
      if (values == null) continue;
      final category = values[groupField.id];
      if (appliesDateRange && !_isWithinSelectedDateRange(category)) {
        continue;
      }
      final rowSubgroupIdentities = <String>{};
      if (subgroupField != null) {
        final subgroupValue = values[subgroupField.id];
        for (final label in
            _categoryLabels(subgroupValue, subgroupField.fieldType)) {
          final identity = _categoryColorIdentity(
            subgroupValue,
            subgroupField.fieldType,
            label,
          );
          if (availableSubgroups.contains(identity)) {
            rowSubgroupIdentities.add(identity);
          } else if (hasOtherSubgroup) {
            rowSubgroupIdentities.add('aggregate:other');
          }
        }
      }
      final List<String> labels;
      if (isDate) {
        final bucket = _dateCategory(context, category);
        if (bucket == null) continue;
        dateOrder[bucket.label] = bucket.order;
        dateStarts[bucket.label] = bucket.start;
        categoryColorIdentities.putIfAbsent(
          bucket.label,
          () => bucket.colorIdentity,
        );
        labels = [bucket.label];
      } else {
        labels = _categoryLabels(category, groupField.fieldType);
        for (final label in labels) {
          categoryColorIdentities.putIfAbsent(
            label,
            () => _categoryColorIdentity(
              category,
              groupField.fieldType,
              label,
            ),
          );
        }
      }
      for (final label in labels.toSet()) {
        members.putIfAbsent(label, () => <String>{}).add(row.rowId);
        final accumulators = totals.putIfAbsent(label,
            () => List.generate(series.length, (_) => _ChartAccumulator()),);
        for (var index = 0; index < series.length; index++) {
          final subgroupIdentity = series[index].subgroupIdentity;
          if (subgroupIdentity != null &&
              !rowSubgroupIdentities.contains(subgroupIdentity)) {
            continue;
          }
          final id = series[index].fieldId;
          final value = id == null ? 1.0 : _parseNumber(values[id]);
          if (value != null) accumulators[index].add(value);
        }
      }
    }
    List<double?> values(List<_ChartAccumulator> accumulators) => [
      for (var index = 0; index < series.length; index++)
        accumulators[index].value(series[index].aggregation),
    ];
    var sorted = totals.entries.where((entry) =>
        values(entry.value).any((value) => value != null && (!_settings.omitZero || value != 0)),).toList();
    if (isDate && _settings.chartType != DatabaseChartType.donut) {
      _fillDateBuckets(
        context,
        totals: totals,
        members: members,
        dateOrder: dateOrder,
        dateStarts: dateStarts,
        categoryColorIdentities: categoryColorIdentities,
        seriesCount: series.length,
        rangeStart: appliesDateRange ? _settings.dateRangeStart : null,
        rangeEnd: appliesDateRange ? _settings.dateRangeEnd : null,
      );
      sorted = totals.entries.toList();
      sorted.sort((a, b) => dateOrder[a.key]!.compareTo(dateOrder[b.key]!));
    } else if (isDate) {
      sorted.sort((a, b) => dateOrder[a.key]!.compareTo(dateOrder[b.key]!));
    } else if (_settings.sort != 'manual') {
      sorted.sort((a, b) => switch (_settings.sort) {
        'label_asc' => a.key.compareTo(b.key), 'label_desc' => b.key.compareTo(a.key),
        'value_asc' => (values(a.value).first ?? double.negativeInfinity).compareTo(values(b.value).first ?? double.negativeInfinity),
        _ => (values(b.value).first ?? double.negativeInfinity).compareTo(values(a.value).first ?? double.negativeInfinity),
      },);
    }
    final useCumulative = _settings.cumulative &&
        (_settings.chartType == DatabaseChartType.bar ||
            _settings.chartType == DatabaseChartType.line) &&
        (isDate || _settings.sort == 'label_asc') &&
        series.every(
          (item) =>
              item.aggregation == DatabaseChartAggregation.sum ||
              item.aggregation == DatabaseChartAggregation.countValues,
        );
    final cumulativeValuesByKey = <String, List<double?>>{};
    if (useCumulative) {
      final totalsBySeries = List<double>.filled(series.length, 0);
      final hasValueBySeries = List<bool>.filled(series.length, false);
      final validTotalBySeries = List<bool>.filled(series.length, true);
      for (final entry in sorted) {
        final currentValues = values(entry.value);
        for (var index = 0; index < currentValues.length; index++) {
          final value = currentValues[index];
          if (value != null && validTotalBySeries[index]) {
            final cumulativeTotal = totalsBySeries[index] + value;
            if (cumulativeTotal.isFinite) {
              totalsBySeries[index] = cumulativeTotal;
            } else {
              validTotalBySeries[index] = false;
            }
            hasValueBySeries[index] = true;
          }
          currentValues[index] = validTotalBySeries[index] &&
                  hasValueBySeries[index]
              ? totalsBySeries[index]
              : null;
        }
        cumulativeValuesByKey[entry.key] = currentValues;
      }
    }
    _ChartPoint point(MapEntry<String, List<_ChartAccumulator>> entry) {
      final bucketStart = dateStarts[entry.key];
      var geometryStart = bucketStart;
      var geometryEnd = bucketStart == null
          ? null
          : _nextDateBucketStart(context, bucketStart);
      if (appliesDateRange && bucketStart != null && geometryEnd != null) {
        final rangeStart = _settings.dateRangeStart;
        final rangeEnd = _settings.dateRangeEnd;
        final rangeEndExclusive = rangeEnd == null
            ? null
            : DateTime(rangeEnd.year, rangeEnd.month, rangeEnd.day + 1);
        if (rangeStart != null && rangeStart.isAfter(geometryStart!)) {
          geometryStart = rangeStart;
        }
        if (rangeEndExclusive != null &&
            rangeEndExclusive.isBefore(geometryEnd)) {
          geometryEnd = rangeEndExclusive;
        }
      }
      final dateStartPosition =
          geometryStart?.millisecondsSinceEpoch.toDouble();
      final dateEndPosition = geometryEnd?.millisecondsSinceEpoch.toDouble();
      final datePosition = dateStartPosition == null || dateEndPosition == null
          ? null
          : (dateStartPosition + dateEndPosition) / 2;
      return _ChartPoint(
          entry.key,
          [
            for (final value in
                cumulativeValuesByKey[entry.key] ?? values(entry.value))
              if (_settings.omitZero && value == 0) null else value,
          ],
          categoryKey: donutCategoryColorKey(
            groupField.id,
            categoryColorIdentities[entry.key] ?? 'label:${entry.key}',
          ),
          rowIds: members[entry.key] ?? const {},
          dateStartPosition: dateStartPosition,
          dateEndPosition: dateEndPosition,
          datePosition: datePosition,
        );
    }
    final List<_ChartPoint> points;
    final categoryLimit = _settings.chartType == DatabaseChartType.donut
        ? 12
        : databaseChartMaxVisibleGroups;
    if (sorted.length <= categoryLimit) {
      points = sorted.map(point).toList();
    } else if (isDate || useCumulative) {
      points = sorted.skip(sorted.length - categoryLimit).map(point).toList();
    } else {
      final other = List.generate(series.length, (_) => _ChartAccumulator());
      for (final entry in sorted.skip(categoryLimit - 1)) {
        for (var index = 0; index < series.length; index++) {
          other[index].merge(entry.value[index]);
        }
      }
      points = [...sorted.take(categoryLimit - 1).map(point),
        _ChartPoint('databaseChart.other'.tr(), values(other),
          categoryKey: donutCategoryColorKey(groupField.id, 'aggregate:other'),
          rowIds: {for (final entry in sorted.skip(categoryLimit - 1)) ...?members[entry.key]},),];
    }
    final pointsWithStableColors = [
      for (var index = 0; index < points.length; index++)
        _ChartPoint(
          points[index].label,
          points[index].values,
          categoryKey: points[index].categoryKey,
          colorIndex: index,
          rowIds: points[index].rowIds,
          datePosition: points[index].datePosition,
          dateStartPosition: points[index].dateStartPosition,
          dateEndPosition: points[index].dateEndPosition,
        ),
    ];
    if (!isDate && _settings.chartType == DatabaseChartType.donut) {
      final orderedLabels = orderDonutCategoryLabels(
        visibleLabels: pointsWithStableColors
            .map((point) => point.label)
            .toList(),
        savedOrder: _settings.donutCategoryOrder,
      );
      final labels = pointsWithStableColors.map((point) => point.label).toSet();
      if (labels.length != pointsWithStableColors.length) {
        // A real category can have the localized "Other" label too. Keep all
        // points in their original order when labels cannot identify them.
        return pointsWithStableColors;
      }
      final pointByLabel = {
        for (final point in pointsWithStableColors) point.label: point,
      };
      return [for (final label in orderedLabels) pointByLabel[label]!];
    }
    return pointsWithStableColors;
  }

  String _categoryColorIdentity(Object? value, FieldType type, String label) {
    if (value is CheckboxCellDataPB) return 'checkbox:${value.isChecked}';
    if (type == FieldType.Checkbox) return 'checkbox:false';
    if (value is SelectOptionCellDataPB) {
      final option = value.selectOptions.firstWhereOrNull(
        (candidate) => candidate.name.trim() == label,
      );
      if (option != null) {
        return option.id.isNotEmpty
            ? 'select-option:${option.id}'
            : 'label:${option.name.trim()}';
      }
      return 'empty';
    }
    if (value == null || (value is String && value.trim().isEmpty)) {
      return 'empty';
    }
    return 'label:$label';
  }

  Future<void> _moveDonutCategory(
    List<_ChartPoint> points,
    int fromIndex,
    int toIndex,
  ) async {
    if (!_canEdit || _isSavingSettings) return;
    final nextOrder = moveDonutCategory(
      visibleLabels: points.map((point) => point.label).toList(),
      savedOrder: _settings.donutCategoryOrder,
      fromIndex: fromIndex,
      toIndex: toIndex,
    );
    await _saveSettings(_settings.copyWith(donutCategoryOrder: nextOrder));
  }

  Future<void> _setDonutCategoryColor(
    List<_ChartPoint> points,
    int index,
    DatabaseChartDonutCategoryColor color,
  ) async {
    if (_settings.chartType != DatabaseChartType.donut ||
        !_canEdit ||
        _isSavingSettings ||
        index < 0 ||
        index >= points.length) {
      return;
    }
    final visibleCategoryKeys =
        points.map((point) => point.categoryKey).toSet();
    final nextColors = updateDonutCategoryColor(
      current: _settings.donutCategoryColors,
      visibleCategoryKeys: visibleCategoryKeys,
      categoryKey: points[index].categoryKey,
      color: color,
    );
    await _saveSettings(
      _settings.copyWith(donutCategoryColors: nextColors),
    );
  }

  Map<String, Color> _resolveDonutCategoryColors(
    BuildContext context,
    ColorScheme colorScheme,
    List<_ChartPoint> points,
    DatabaseChartType chartType, {
    required List<Color> palette,
    required ({double minimum, double maximum})? valueRange,
    required Color shadeColor,
  }) {
    if (chartType != DatabaseChartType.donut) return const {};
    Color? colorFor(DatabaseChartDonutCategoryColor color) =>
        _resolveChartColorName(color.name, colorScheme, context);
    final colors = <String, Color>{};
    for (var index = 0; index < points.length; index++) {
      final point = points[index];
      final selected = _settings.donutCategoryColors[point.categoryKey];
      final color = selected == null ? null : colorFor(selected);
      if (!_settings.colorByValue) {
        if (color != null) colors[point.categoryKey] = color;
        continue;
      }
      final baseColor =
          color ?? palette[(point.colorIndex ?? index) % palette.length];
      colors[point.categoryKey] = _shadeChartValue(
        baseColor,
        point.values.first,
        valueRange,
        shadeColor,
      );
    }
    return Map.unmodifiable(colors);
  }

  Future<void> _setChartSeriesColor(
    List<_ChartSeries> series,
    int index,
    DatabaseChartSeriesColor color,
  ) async {
    if (!_canEdit ||
        _isSavingSettings ||
        index < 0 ||
        index >= series.length) {
      return;
    }
    final visibleSeriesKeys = series.map((item) => item.colorKey).toSet();
    final nextColors = updateChartSeriesColor(
      current: _settings.seriesColors,
      visibleSeriesKeys: visibleSeriesKeys,
      seriesKey: series[index].colorKey,
      color: color,
    );
    final customColors = Map<String, String>.of(_settings.customSeriesColors)
      ..remove(series[index].colorKey);
    await _saveSettings(
      _settings.copyWith(
        seriesColors: nextColors,
        customSeriesColors: Map.unmodifiable(customColors),
      ),
    );
  }

  Future<void> _setChartSeriesCustomColor(
    List<_ChartSeries> series,
    int index,
    String colorHex,
  ) async {
    if (!_canEdit ||
        _isSavingSettings ||
        index < 0 ||
        index >= series.length) {
      return;
    }
    final key = series[index].colorKey;
    final visibleSeriesKeys = series.map((item) => item.colorKey).toSet();
    final customColors = updateCustomChartSeriesColor(
      current: _settings.customSeriesColors,
      visibleSeriesKeys: visibleSeriesKeys,
      seriesKey: key,
      colorHex: colorHex,
    );
    await _saveSettings(
      _settings.copyWith(
        // Keep the legacy semantic value as the fallback for older clients;
        // this client's custom value takes precedence until reset or replaced.
        seriesColors: _settings.seriesColors,
        customSeriesColors: customColors,
      ),
    );
  }

  Map<String, Color> _resolveChartSeriesColors(
    BuildContext context,
    List<_ChartSeries> series,
    DatabaseChartType chartType,
  ) {
    if (chartType != DatabaseChartType.bar &&
        chartType != DatabaseChartType.line) {
      return const {};
    }
    final colorScheme = Theme.of(context).colorScheme;
    Color? colorFor(DatabaseChartSeriesColor color) =>
        _resolveChartColorName(color.name, colorScheme, context);
    final colors = <String, Color>{};
    for (final item in series) {
      final custom = _chartCustomSeriesColor(
        _settings.customSeriesColors[item.colorKey],
      );
      if (custom != null) {
        colors[item.colorKey] = custom;
        continue;
      }
      final selected = _settings.seriesColors[item.colorKey];
      if (selected == null) continue;
      final color = colorFor(selected);
      if (color != null) colors[item.colorKey] = color;
    }
    return Map.unmodifiable(colors);
  }

  ({String label, int order, String colorIdentity, DateTime start})? _dateCategory(
    BuildContext context,
    Object? value,
  ) {
    final date = _dateValue(value);
    return date == null ? null : _dateBucket(context, date);
  }

  DateTime? _dateValue(Object? value) {
    if (value is! DateCellDataPB || !value.hasTimestamp()) return null;
    try {
      return DateTime.fromMillisecondsSinceEpoch(
        value.timestamp.toInt() * 1000,
      );
    } catch (_) {
      return null;
    }
  }

  bool _isWithinSelectedDateRange(Object? value) {
    final start = _settings.dateRangeStart;
    final end = _settings.dateRangeEnd;
    if (start == null && end == null) return true;
    final date = _dateValue(value);
    if (date == null) return false;
    if (start != null && date.isBefore(start)) return false;
    if (end != null &&
        !date.isBefore(DateTime(end.year, end.month, end.day + 1))) {
      return false;
    }
    return true;
  }

  ({String label, int order, String colorIdentity, DateTime start}) _dateBucket(
    BuildContext context,
    DateTime date,
  ) {
    final isPersian = context.locale.languageCode == 'fa';
    final locale = context.locale.toLanguageTag();
    final numbers = NumberFormat('0', locale);
    if (isPersian) {
      final jalali = Jalali.fromDateTime(date);
      final year = numbers.format(jalali.year);
      return switch (_settings.dateBucket) {
        DatabaseChartDateBucket.day => (
            label: formatAppFlowyDate(context, date),
            order: jalali.year * 10000 + jalali.month * 100 + jalali.day,
            colorIdentity: 'day:${date.year}-${date.month}-${date.day}',
            start: DateTime(date.year, date.month, date.day),
          ),
        DatabaseChartDateBucket.month => (
            label: '${jalali.formatter.mN} $year',
            order: jalali.year * 100 + jalali.month,
            colorIdentity: 'month:jalali:${jalali.year}:${jalali.month}',
            start: Jalali(jalali.year, jalali.month).toDateTime(),
          ),
        DatabaseChartDateBucket.year => (
            label: year,
            order: jalali.year,
            colorIdentity: 'year:jalali:${jalali.year}',
            start: Jalali(jalali.year, 1).toDateTime(),
          ),
      };
    }
    return switch (_settings.dateBucket) {
      DatabaseChartDateBucket.day => (
          label: formatAppFlowyDate(context, date),
          order: date.year * 10000 + date.month * 100 + date.day,
          colorIdentity: 'day:${date.year}-${date.month}-${date.day}',
          start: DateTime(date.year, date.month, date.day),
        ),
      DatabaseChartDateBucket.month => (
          label: DateFormat.yMMM(locale).format(date),
          order: date.year * 100 + date.month,
          colorIdentity: 'month:gregorian:${date.year}:${date.month}',
          start: DateTime(date.year, date.month),
        ),
      DatabaseChartDateBucket.year => (
          label: DateFormat.y(locale).format(date),
          order: date.year,
          colorIdentity: 'year:gregorian:${date.year}',
          start: DateTime(date.year),
        ),
    };
  }

  DateTime _nextDateBucketStart(BuildContext context, DateTime start) {
    if (_settings.dateBucket == DatabaseChartDateBucket.day) {
      return DateTime(start.year, start.month, start.day + 1);
    }
    if (context.locale.languageCode == 'fa') {
      final current = Jalali.fromDateTime(start);
      if (_settings.dateBucket == DatabaseChartDateBucket.year) {
        return Jalali(current.year + 1, 1).toDateTime();
      }
      return current.month == 12
          ? Jalali(current.year + 1, 1).toDateTime()
          : Jalali(current.year, current.month + 1).toDateTime();
    }
    return _settings.dateBucket == DatabaseChartDateBucket.year
        ? DateTime(start.year + 1)
        : DateTime(start.year, start.month + 1);
  }

  DateTime _previousDateBucketStart(BuildContext context, DateTime start) {
    if (_settings.dateBucket == DatabaseChartDateBucket.day) {
      return DateTime(start.year, start.month, start.day - 1);
    }
    if (context.locale.languageCode == 'fa') {
      final current = Jalali.fromDateTime(start);
      if (_settings.dateBucket == DatabaseChartDateBucket.year) {
        return Jalali(current.year - 1, 1).toDateTime();
      }
      return current.month == 1
          ? Jalali(current.year - 1, 12).toDateTime()
          : Jalali(current.year, current.month - 1).toDateTime();
    }
    return _settings.dateBucket == DatabaseChartDateBucket.year
        ? DateTime(start.year - 1)
        : DateTime(start.year, start.month - 1);
  }

  void _fillDateBuckets(
    BuildContext context, {
    required Map<String, List<_ChartAccumulator>> totals,
    required Map<String, Set<String>> members,
    required Map<String, int> dateOrder,
    required Map<String, DateTime> dateStarts,
    required Map<String, String> categoryColorIdentities,
    required int seriesCount,
    DateTime? rangeStart,
    DateTime? rangeEnd,
  }) {
    if (dateStarts.isEmpty) return;
    final existing = dateStarts.values.toList()..sort();
    final first = rangeStart == null
        ? existing.first
        : _dateBucket(context, rangeStart).start;
    final last = rangeEnd == null
        ? existing.last
        : _dateBucket(context, rangeEnd).start;
    if (last.isBefore(first)) return;
    var windowStart = last;
    for (var index = 1; index < databaseChartMaxVisibleGroups; index++) {
      final previous = _previousDateBucketStart(context, windowStart);
      if (previous.isBefore(first)) break;
      windowStart = previous;
    }
    var cursor = windowStart.isAfter(first) ? windowStart : first;
    var inserted = 0;
    while (!cursor.isAfter(last) && inserted < databaseChartMaxVisibleGroups) {
      final bucket = _dateBucket(context, cursor);
      if (!totals.containsKey(bucket.label)) {
        totals[bucket.label] = List.generate(seriesCount, (_) => _ChartAccumulator());
        members[bucket.label] = <String>{};
        dateOrder[bucket.label] = bucket.order;
        dateStarts[bucket.label] = bucket.start;
        categoryColorIdentities[bucket.label] = bucket.colorIdentity;
      }
      inserted++;
      cursor = _nextDateBucketStart(context, cursor);
    }
  }

  List<String> _categoryLabels(Object? value, FieldType type) {
    if (value is SelectOptionCellDataPB) {
      final options = value.selectOptions
          .map((option) => option.name.trim())
          .where((name) => name.isNotEmpty)
          .toSet()
          .toList();
      return options.isEmpty ? ['databaseChart.emptyValue'.tr()] : options;
    }
    if (value is CheckboxCellDataPB) {
      return [
        value.isChecked
            ? 'databaseChart.checked'.tr()
            : 'databaseChart.unchecked'.tr(),
      ];
    }
    if (value is String) {
      final label = value.trim();
      return [label.isEmpty ? 'databaseChart.emptyValue'.tr() : label];
    }
    if (type == FieldType.Checkbox) {
      return ['databaseChart.unchecked'.tr()];
    }
    return ['databaseChart.emptyValue'.tr()];
  }

  double? _parseNumber(Object? value) => parseChartNumber(value);

  Future<Object?> _loadCell(RowInfo row, FieldInfo field) async {
    final cellContext = CellContext(fieldId: field.id, rowId: row.rowId);
    // Do not populate the editable grid's shared cache from an in-flight
    // chart request: a cancelled generation could overwrite a newer value.
    final result = await CellBackendService.getCell(
      viewId: widget.view.id,
      cellContext: cellContext,
    );
    return result.fold(
      (cell) {
        if (cell.data.isEmpty) return null;
        try {
          final Object parsed = switch (field.fieldType) {
            FieldType.SingleSelect ||
            FieldType.MultiSelect =>
              SelectOptionCellDataPB.fromBuffer(cell.data),
            FieldType.Checkbox => CheckboxCellDataPB.fromBuffer(cell.data),
            FieldType.DateTime => DateCellDataPB.fromBuffer(cell.data),
            FieldType.URL => URLCellDataPB.fromBuffer(cell.data).content,
            FieldType.RichText || FieldType.Number => utf8.decode(cell.data),
            _ => utf8.decode(cell.data),
          };
          return parsed;
        } catch (error) {
          throw FormatException('Unable to decode chart cell: $error');
        }
      },
      (error) => throw StateError('Unable to read chart cell: $error'),
    );
  }

  void _onGridStateChanged(BuildContext context, GridState state) {
    _latestState = state;
    state.loadingState.whenOrNull(
      loading: _invalidateSourceRead,
      idle: _invalidateSourceRead,
      finish: (result) {
        result.fold((_) => _loadChartData(state), (_) => _invalidateSourceRead());
      },
    );
  }

  void _invalidateSourceRead() {
    _loadGeneration++;
    _loadSignature = null;
    _chartRefreshTimer?.cancel();
    _clearCellListeners();
    _cellValuesByRowId.clear();
    _matchingRowIds = {};
    if (mounted) {
      setState(() {
        _chartDataFailed = false;
        _isLoadingChartData = true;
      });
    }
  }

  void _loadChartData(GridState state) {
    if (!_settings.filters.isValidFor(_filterFields(state.fields))) {
      _loadGeneration++;
      _loadSignature = null;
      _cellValuesByRowId.clear();
      _matchingRowIds = {};
      _clearCellListeners();
      if (mounted) setState(() { _isLoadingChartData = false; _chartDataFailed = false; });
      return;
    }
    final groupFields = _groupFields(state.fields);
    final isNumber = _settings.chartType == DatabaseChartType.number;
    final groupField = isNumber ? null : _effectiveGroupField(groupFields);
    final subgroupField = isNumber || !_supportsMultipleSeries
        ? null
        : _effectiveSubgroupField(groupFields, groupField);
    if (groupField == null && !isNumber) {
      _loadGeneration++;
      _cellValuesByRowId.clear();
      _loadSignature = null;
      _clearCellListeners();
      _chartDataFailed = false;
      if (mounted) setState(() => _isLoadingChartData = false);
      return;
    }
    final numberFields = state.fields
        .where((field) => field.fieldType == FieldType.Number)
        .toList();
    if (!_hasConfiguredFields(groupFields, numberFields)) {
      _invalidateSourceRead();
      return;
    }
    final valueField = _effectiveValueField(numberFields);
    final metrics = _effectiveMetrics(numberFields);
    final readFields = <String, FieldInfo>{
      if (groupField != null) groupField.id: groupField,
      if (subgroupField != null) subgroupField.id: subgroupField,
      if (valueField != null) valueField.id: valueField,
      for (final metric in metrics) metric.fieldId: numberFields.firstWhere((field) => field.id == metric.fieldId),
      for (final rule in _settings.filters.allRules)
        rule.fieldId: state.fields.firstWhere((field) => field.id == rule.fieldId),
    }.values.toList();
    _syncCellListeners(state, readFields);
    final signature = [
      _settings.chartType.name,
      _settings.dateRangeStart == null
          ? ''
          : chartDateString(_settings.dateRangeStart!),
      _settings.dateRangeEnd == null
          ? ''
          : chartDateString(_settings.dateRangeEnd!),
      jsonEncode(_settings.filters.toJson()),
      groupField?.id ?? '',
      subgroupField?.id ?? '',
      readFields.map((field) => '${field.id}:${field.fieldType.value}').join(','),
      state.fields.map((field) => field.id).join(','),
      state.reason.runtimeType.toString(),
      identityHashCode(state.reason).toString(),
      state.rowInfos.map((row) => row.rowId).join(','),
    ].join('|');
    if (signature == _loadSignature) return;

    _loadSignature = signature;
    final generation = ++_loadGeneration;
    _cellValuesByRowId.clear();
    _matchingRowIds = {};
    _chartDataFailed = false;
    if (readFields.isEmpty) {
      if (mounted) setState(() => _isLoadingChartData = false);
      return;
    }
    if (mounted) {
      setState(() => _isLoadingChartData = true);
    }
    unawaited(_loadChartRows(state, readFields, generation));
  }

  Future<void> _loadChartRows(
    GridState state, List<FieldInfo> fields, int generation,
  ) async {
    final loaded = <String, Map<String, Object?>>{};
    final filters = _settings.filters;
    final conditionIds = filters.allRules.map((rule) => rule.fieldId).toSet();
    final conditionFields = fields.where((field) => conditionIds.contains(field.id)).toList();
    final metricFields = fields.where((field) => !conditionIds.contains(field.id)).toList();
    final matching = <String>{};
    final rows = state.rowInfos;
    try {
      final authorize = widget.authorizeRead;
      if (authorize != null && !await authorize()) {
        return;
      }
      for (var start = 0; start < rows.length; start += 16) {
        if (!mounted || generation != _loadGeneration) return;
        final batch = rows.sublist(start, math.min(start + 16, rows.length));
        final results = await Future.wait(batch.map((row) async {
          final values = <String, Object?>{};
          Future<void> readFields(List<FieldInfo> selected) async {
            for (final field in selected) {
              if (!mounted || generation != _loadGeneration) return;
              final pool = widget.readPool;
              values[field.id] = pool == null
                  ? await _loadCell(row, field)
                  : await pool.run(() async {
                      if (!mounted || generation != _loadGeneration) return null;
                      return await _loadCell(row, field);
                    });
            }
          }
          await readFields(conditionFields);
          final matches = filters.matches(values);
          if (matches) await readFields(metricFields);
          return (rowId: row.rowId, values: values, matches: matches);
        }),);
        if (!mounted || generation != _loadGeneration) return;
        for (final result in results) {
          if (result.matches) {
            matching.add(result.rowId);
            loaded[result.rowId] = result.values;
          }
        }
      }
      if (!mounted || generation != _loadGeneration) return;
      if (authorize != null && !await authorize()) {
        return;
      }
      if (!mounted || generation != _loadGeneration) return;
      setState(() {
        _cellValuesByRowId.addAll(loaded);
        _matchingRowIds = matching;
        _isLoadingChartData = false;
      });
    } catch (error) {
      if (!mounted || generation != _loadGeneration) return;
      Log.error(error);
      setState(() {
        _chartDataFailed = true;
        _isLoadingChartData = false;
        _cellValuesByRowId.clear();
      });
    }
  }

  void _syncCellListeners(GridState state, List<FieldInfo> fields) {
    final expected = <String, CellContext>{};
    final subscriptions = chartCellSubscriptions(
      usesSharedGridBloc: widget.sharedGridBloc != null,
      rowIds: state.rowInfos.map((row) => row.rowId),
      fieldIds: fields.map((field) => field.id),
    );
    for (final subscription in subscriptions) {
      expected[subscription.key] = CellContext(
        fieldId: subscription.fieldId,
        rowId: subscription.rowId,
      );
    }

    final removed = _cellListeners.keys
        .where((key) => !expected.containsKey(key))
        .toList(growable: false);
    for (final key in removed) {
      unawaited(_cellListeners.remove(key)!.stop());
    }

    for (final entry in expected.entries) {
      if (_cellListeners.containsKey(entry.key)) continue;
      final cellContext = entry.value;
      _cellListeners[entry.key] = CellListener(
        rowId: cellContext.rowId,
        fieldId: cellContext.fieldId,
      )..start(
          onCellChanged: (result) {
            result.fold(
              (_) => _scheduleCellRefresh(),
              Log.error,
            );
          },
        );
    }
  }

  void _clearCellListeners() {
    for (final listener in _cellListeners.values) {
      unawaited(listener.stop());
    }
    _cellListeners.clear();
  }

  void _scheduleCellRefresh() {
    if (!mounted) return;
    _loadGeneration++;
    _loadSignature = null;
    setState(() {
      _chartDataFailed = false;
      _isLoadingChartData = true;
    });
    _chartRefreshTimer?.cancel();
    _chartRefreshTimer = Timer(const Duration(milliseconds: 120), () {
      final state = _latestState;
      if (!mounted || state == null) return;
      _loadSignature = null;
      _onGridStateChanged(context, state);
    });
  }

  Future<void> _saveSettings(ChartViewSettings nextSettings) async {
    if (!nextSettings.dateRangeValid) return;
    if (nextSettings.cumulative && nextSettings.stacked) {
      nextSettings = nextSettings.copyWith(cumulative: false);
    }
    if (nextSettings.cumulative && nextSettings.stackedArea) {
      nextSettings = nextSettings.copyWith(cumulative: false);
    }
    final latestState = _latestState;
    if (nextSettings.cumulative && latestState != null &&
        !_canUseCumulativeSettings(
          nextSettings,
          _groupFields(latestState.fields),
          latestState.fields
              .where((field) => field.fieldType == FieldType.Number)
              .toList(),
        )) {
      nextSettings = nextSettings.copyWith(cumulative: false);
    }
    if (_isSavingSettings || !_canEdit) return;
    if (nextSettings.dateRangeValid == _settings.dateRangeValid &&
        jsonEncode(nextSettings.toJson()) == jsonEncode(_settings.toJson())) {
      return;
    }
    final previousSettings = _settings;
    setState(() {
      _isSavingSettings = true;
      _chartDataFailed = false;
      _loadGeneration++;
      _settings = nextSettings;
      _loadSignature = null;
    });
    final saveCard = widget.onSaveCardSettings;
    if (saveCard != null) {
      var success = false;
      try {
        success = await saveCard(previousSettings, nextSettings);
      } catch (error) {
        Log.error(error);
      }
      if (!mounted) return;
      setState(() {
        _isSavingSettings = false;
        _settings = success ? nextSettings : (widget.cardSettings ?? previousSettings);
        _loadGeneration++;
        _loadSignature = null;
        _isLoadingChartData = true;
      });
      // The parent may have received newer metadata while this card saved.
      // Reconcile after its scheduled rebuild, then read the current rows.
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        _settings = widget.cardSettings ?? _settings;
        _loadSignature = null;
        _onGridStateChanged(context, _gridBloc.state);
      });
      return;
    }
    // A card must never change the kind or standalone chart settings of its view.
    if (widget.sharedGridBloc != null) {
      setState(() {
        _isSavingSettings = false;
        _settings = previousSettings;
      });
      _loadChartData(_gridBloc.state);
      return;
    }
    final result = await ViewBackendService.updateViewExtra(
      viewId: widget.view.id,
      update: (extra) {
        if (!_canEdit || extra[appFlowyDatabaseViewKindKey] != appFlowyChartViewKind) {
          throw const FormatException('Chart is read-only or changed');
        }
        final current = ChartViewSettings.fromJson(extra[appFlowyChartViewSettingsKey]);
        if (jsonEncode(current.toJson()) != jsonEncode(previousSettings.toJson())) {
          throw const FormatException('Chart settings changed elsewhere');
        }
        extra[appFlowyDatabaseViewKindKey] = appFlowyChartViewKind;
        final stored = extra[appFlowyChartViewSettingsKey];
        final merged = stored is Map
            ? Map<String, dynamic>.from(stored)
            : <String, dynamic>{};
        merged.addAll(nextSettings.toJson());
        if (nextSettings.groupByFieldId == null) {
          merged.remove('group_by_field_id');
        }
        if (nextSettings.subgroupByFieldId == null) {
          merged.remove('subgroup_by_field_id');
        }
        if (nextSettings.dateRangeStart == null) {
          merged.remove('date_range_start');
        }
        if (nextSettings.dateRangeEnd == null) {
          merged.remove('date_range_end');
        }
        if (nextSettings.valueFieldId == null) {
          merged.remove('value_field_id');
        }
        if (nextSettings.donutCategoryColors.isEmpty) {
          merged.remove('donut_category_colors');
        }
        if (nextSettings.seriesColors.isEmpty) {
          merged.remove('series_colors');
        }
        if (nextSettings.customSeriesColors.isEmpty) {
          merged.remove('series_custom_colors');
        }
        if (nextSettings.hiddenSeriesKeys.isEmpty) {
          merged.remove('hidden_series_keys');
        }
        merged.remove('hidden_donut_category_keys');
        if (nextSettings.hiddenGroupKeys.isEmpty) {
          merged.remove('hidden_group_keys');
        }
        if (nextSettings.xAxisName == null) {
          merged.remove('x_axis_name');
        }
        if (nextSettings.yAxisName == null) {
          merged.remove('y_axis_name');
        }
        extra[appFlowyChartViewSettingsKey] = merged;
      },
    );
    if (!mounted) return;
    setState(() => _isSavingSettings = false);
    result.fold(
      (_) {
        final state = _latestState;
        if (state != null) _loadChartData(state);
      },
      (_) {
        setState(() {
          _settings = previousSettings;
          _loadSignature = null;
        });
        final state = _latestState;
        if (state != null) _loadChartData(state);
        unawaited(_reloadStandaloneSettings());
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('databaseChart.saveFailed'.tr())),
        );
      },
    );
  }

  Future<void> _reloadStandaloneSettings() async {
    if (widget.sharedGridBloc != null || _isSavingSettings) return;
    final before = jsonEncode(_settings.toJson());
    final result = await ViewBackendService.getView(widget.view.id);
    if (!mounted || _isSavingSettings || before != jsonEncode(_settings.toJson())) return;
    result.fold((view) {
      if (!isChartDatabaseView(view)) return;
      setState(() {
        _settings = ChartViewSettings.fromExtra(view.extra);
        _loadSignature = null;
        _isLoadingChartData = true;
      });
      _onGridStateChanged(context, _gridBloc.state);
    }, Log.error,);
  }

  String _chartTypeLabel(DatabaseChartType type) => switch (type) {
        DatabaseChartType.bar => 'databaseChart.bar'.tr(),
        DatabaseChartType.line => 'databaseChart.line'.tr(),
        DatabaseChartType.donut => 'databaseChart.donut'.tr(),
        DatabaseChartType.number => 'databaseChart.number'.tr(),
      };

  List<Color> _chartColors(
    ColorScheme scheme, {
    DatabaseChartDonutPalette donutPalette =
        DatabaseChartDonutPalette.primary,
  }) {
    final palette = [
      scheme.primary,
      scheme.tertiary,
      scheme.secondary,
      scheme.error,
      scheme.primaryContainer,
      scheme.secondaryContainer,
      scheme.tertiaryContainer,
      Color.lerp(scheme.primary, scheme.secondary, .35)!,
      Color.lerp(scheme.secondary, scheme.tertiary, .5)!,
      Color.lerp(scheme.tertiary, scheme.primary, .65)!,
    ];
    final offset = donutPalette.colorOffset;
    return [
      for (var index = 0; index < palette.length; index++)
        palette[(index + offset) % palette.length],
    ];
  }
}

class _ChartAccumulator {
  int count = 0;
  double sum = 0;
  double? minimum;
  double? maximum;

  void add(double number) {
    count++;
    sum += number;
    minimum = minimum == null ? number : math.min(minimum!, number);
    maximum = maximum == null ? number : math.max(maximum!, number);
  }

  void merge(_ChartAccumulator other) {
    count += other.count;
    sum += other.sum;
    if (other.minimum != null) {
      minimum = minimum == null
          ? other.minimum
          : math.min(minimum!, other.minimum!);
    }
    if (other.maximum != null) {
      maximum = maximum == null
          ? other.maximum
          : math.max(maximum!, other.maximum!);
    }
  }

  double? value(DatabaseChartAggregation aggregation) {
    final result = switch (aggregation) {
      DatabaseChartAggregation.countValues => count.toDouble(),
      DatabaseChartAggregation.sum => count == 0 ? null : sum,
      DatabaseChartAggregation.average => count == 0 ? null : sum / count,
      DatabaseChartAggregation.minimum => minimum,
      DatabaseChartAggregation.maximum => maximum,
    };
    return result != null && result.isFinite ? result : null;
  }
}

class _ChartSeries {
  const _ChartSeries(
    this.fieldId,
    this.label,
    this.aggregation, {
    required this.colorKey,
    this.subgroupIdentity,
  });
  final String? fieldId;
  final String label;
  final DatabaseChartAggregation aggregation;
  final String colorKey;
  final String? subgroupIdentity;
}

class _ChartSubgroup {
  const _ChartSubgroup(this.identity, this.label);

  final String identity;
  final String label;
}

class _ChartPoint {
  const _ChartPoint(
    this.label,
    this.values, {
    required this.categoryKey,
    this.colorIndex,
    this.rowIds = const {},
    this.datePosition,
    this.dateStartPosition,
    this.dateEndPosition,
  });
  final String label;
  final List<double?> values;
  final String categoryKey;
  final int? colorIndex;
  final Set<String> rowIds;
  final double? datePosition;
  final double? dateStartPosition;
  final double? dateEndPosition;
}

const _maxChartValueShade = .32;

({double minimum, double maximum})? _chartPointValueRange(
  List<_ChartPoint> points,
) {
  double? minimum;
  double? maximum;
  for (final point in points) {
    for (final value in point.values) {
      if (value == null || !value.isFinite) continue;
      minimum = minimum == null ? value : math.min(minimum, value).toDouble();
      maximum = maximum == null ? value : math.max(maximum, value).toDouble();
    }
  }
  if (minimum == null || maximum == null) return null;
  return (minimum: minimum, maximum: maximum);
}

Color _shadeChartValue(
  Color baseColor,
  double? value,
  ({double minimum, double maximum})? range,
  Color shadeColor,
) {
  if (value == null || !value.isFinite || range == null) return baseColor;
  final span = range.maximum - range.minimum;
  if (span <= 0) return baseColor;
  final progress =
      ((value - range.minimum) / span).clamp(0.0, 1.0).toDouble();
  return Color.lerp(baseColor, shadeColor, progress * _maxChartValueShade) ??
      baseColor;
}

class _DatabaseChartPainter extends CustomPainter {
  const _DatabaseChartPainter({
    required this.points,
    required this.seriesCount,
    required this.visibleSeriesIndexes,
    required this.visibleDonutPointIndexes,
    required this.chartType,
    this.stacked = false,
    this.stackedArea = false,
    required this.donutHoleSize,
    required this.colorByValue,
    required this.valueRange,
    required this.valueShadeColor,
    required this.donutCategoryColors,
    required this.seriesColors,
    required this.donutDataLabelMode,
    required this.colors,
    required this.gridColor,
    required this.labelColor,
    required this.donutLabelColor,
    required this.surfaceColor,
    required this.textDirection,
    this.labelFontFamily,
    required this.formatValue,
    required this.formatPercent,
    this.highlighted,
    this.horizontal = false,
    this.xAxisName,
    this.yAxisName,
    this.showGridLines = true,
    this.smoothLine = false,
    this.gradientArea = false,
    this.showDonutTotalInCenter = false,
    this.axisMin, this.axisMax, this.referenceLines = const [], this.showValues = false,
  });

  final List<_ChartPoint> points;
  final int seriesCount;
  final List<int> visibleSeriesIndexes;
  final List<int> visibleDonutPointIndexes;
  final DatabaseChartType chartType;
  final bool stacked;
  final bool stackedArea;
  final DatabaseChartDonutHoleSize donutHoleSize;
  final bool colorByValue;
  final ({double minimum, double maximum})? valueRange;
  final Color valueShadeColor;
  final Map<String, Color> donutCategoryColors;
  final List<Color?> seriesColors;
  final DatabaseChartDonutDataLabelMode donutDataLabelMode;
  final List<Color> colors;
  final Color gridColor;
  final Color labelColor;
  final Color donutLabelColor;
  final Color surfaceColor;
  final TextDirection textDirection;
  final String? labelFontFamily;
  final String Function(num) formatValue;
  final String Function(num) formatPercent;
  final int? highlighted;
  final bool horizontal;
  final String? xAxisName;
  final String? yAxisName;
  final bool showGridLines;
  final bool smoothLine;
  final bool gradientArea;
  final bool showDonutTotalInCenter;
  final double? axisMin, axisMax;
  final List<double> referenceLines;
  final bool showValues;

  int? categoryAt(Offset position, Size size) {
    if (points.isEmpty) return null;
    if (chartType == DatabaseChartType.donut) {
      final side = math.min(size.width, size.height) * .78;
      final center = Offset(size.width / 2, size.height / 2);
      final delta = position - center;
      final stroke = side * (1 - donutHoleSize.holeRatio) / (1 + donutHoleSize.holeRatio);
      if ((delta.distance - side / 2).abs() > stroke / 2) return null;
      final total = chartDonutTotal([
        for (final index in visibleDonutPointIndexes)
          points[index].values.first,
      ]);
      if (total <= 0) return null;
      final angle = (math.atan2(delta.dy, delta.dx) + math.pi / 2 + math.pi * 2) % (math.pi * 2);
      var end = 0.0;
      for (final i in visibleDonutPointIndexes) {
        end += math.pi * 2 * math.max(0.0, points[i].values.first ?? 0.0) / total;
        if (angle < end) return i;
      }
      return null;
    }
    if (visibleSeriesIndexes.isEmpty) return null;
    if (horizontal) {
      final rect = _horizontalPlot(size);
      if (!rect.contains(position)) return null;
      if (_dateAxisDomain != null) {
        var closestIndex = 0;
        var closestDistance = double.infinity;
        for (var index = 0; index < points.length; index++) {
          final distance = (position.dy - _categoryY(rect, index)).abs();
          if (distance < closestDistance) {
            closestIndex = index;
            closestDistance = distance;
          }
        }
        return closestIndex;
      }
      return ((position.dy - rect.top) / rect.height * points.length).floor().clamp(0, points.length - 1).toInt();
    }
    final plot = _verticalPlot(
      size,
      top: chartType == DatabaseChartType.line ? 20 : 16,
      defaultBottom: 28,
    );
    if (!plot.contains(position)) return null;
    if (_dateAxisDomain != null) {
      var closestIndex = 0;
      var closestDistance = double.infinity;
      for (var index = 0; index < points.length; index++) {
        final distance = (position.dx - _categoryX(plot, index)).abs();
        if (distance < closestDistance) {
          closestIndex = index;
          closestDistance = distance;
        }
      }
      return closestIndex;
    }
    final fraction = (position.dx - plot.left) / plot.width;
    final index = (fraction * points.length).floor();
    return textDirection == TextDirection.rtl ? points.length - 1 - index : index;
  }

  @override
  void paint(Canvas canvas, Size size) {
    if (points.isEmpty) return;
    switch (chartType) {
      case DatabaseChartType.bar:
        if (horizontal) { _paintHorizontalBars(canvas, size); } else { _paintBars(canvas, size); }
      case DatabaseChartType.line:
        _paintLine(canvas, size);
      case DatabaseChartType.donut:
        _paintDonut(canvas, size);
      case DatabaseChartType.number:
        break;
    }
  }

  (double, double) _valueRange() {
    if ((stacked && chartType == DatabaseChartType.bar) ||
        (stackedArea && chartType == DatabaseChartType.line)) {
      var minimum = 0.0;
      var maximum = 0.0;
      for (final point in points) {
        var positive = 0.0;
        var negative = 0.0;
        for (final index in visibleSeriesIndexes) {
          if (index >= point.values.length) continue;
          final value = point.values[index];
          if (value == null) continue;
          if (value >= 0) {
            positive += value;
          } else {
            negative += value;
          }
        }
        minimum = math.min(minimum, negative).toDouble();
        maximum = math.max(maximum, positive).toDouble();
      }
      final min = axisMin ?? minimum;
      final max = axisMax ?? maximum;
      if (min < max) return (min, max);
      return (minimum, maximum <= minimum ? minimum + 1 : maximum);
    }
    final values = [
      for (final point in points)
        for (final index in visibleSeriesIndexes)
          if (index < point.values.length)
            if (point.values[index] != null) point.values[index]!,
    ];
    if (values.isEmpty) return (0.0, 1.0);
    final automaticMin = math.min(0.0, values.reduce(math.min)).toDouble();
    final automaticMax = math.max(0.0, values.reduce(math.max)).toDouble();
    final min = axisMin ?? automaticMin;
    final max = axisMax ?? automaticMax;
    if (min >= max) return (automaticMin, automaticMax <= automaticMin ? automaticMin + 1 : automaticMax);
    return (min, max);
  }

  double _valueY(Rect plotRect, double value, double minimum, double maximum) {
    final fraction = ((value - minimum) / (maximum - minimum)).clamp(0.0, 1.0);
    return plotRect.bottom - plotRect.height * fraction;
  }

  void _paintGrid(
    Canvas canvas,
    Rect plotRect,
    double minimum,
    double maximum,
    Size size,
  ) {
    final paint = Paint()
      ..color = gridColor.withValues(alpha: .72)
      ..strokeWidth = 1;
    final labelStyle = TextStyle(
      fontFamily: labelFontFamily,
      color: labelColor,
      fontSize: 11,
      fontWeight: FontWeight.w400,
    );
    for (var index = 0; index <= 4; index++) {
      final fraction = index / 4;
      final y = plotRect.bottom - plotRect.height * fraction;
      if (showGridLines) {
        canvas.drawLine(
          Offset(plotRect.left, y),
          Offset(plotRect.right, y),
          paint,
        );
      }
      final label = TextPainter(
        text: TextSpan(
          text: formatValue(minimum + (maximum - minimum) * fraction),
          style: labelStyle,
        ),
        textDirection: textDirection,
      )..layout(
          maxWidth: math.max(
            1.0,
            textDirection == TextDirection.rtl
                ? size.width - plotRect.right -
                    (yAxisName?.trim().isNotEmpty == true ? 32 : 8)
                : plotRect.left -
                    (yAxisName?.trim().isNotEmpty == true ? 32 : 8),
          ),
        );
      final labelX = textDirection == TextDirection.rtl
          ? plotRect.right + 8
          : plotRect.left - label.width - 8;
      label.paint(canvas, Offset(labelX, y - 7));
    }
    for (final reference in referenceLines.where((value) => value >= minimum && value <= maximum)) {
      final y = _valueY(plotRect, reference, minimum, maximum);
      canvas.drawLine(Offset(plotRect.left, y), Offset(plotRect.right, y), Paint()..color = labelColor..strokeWidth = 1.3);
      final text = TextPainter(text: TextSpan(text: formatValue(reference), style: TextStyle(fontFamily: labelFontFamily, color: labelColor, fontSize: 10)), textDirection: textDirection)..layout();
      final labelX = textDirection == TextDirection.rtl
          ? plotRect.right - text.width - 4
          : plotRect.left + 4;
      text.paint(canvas, Offset(labelX, y - 13));
    }
  }

  Rect _verticalPlot(
    Size size, {
    required double top,
    required double defaultBottom,
  }) {
    final hasYAxisName = yAxisName?.trim().isNotEmpty == true;
    final hasXAxisName = xAxisName?.trim().isNotEmpty == true;
    final yAxisMargin = hasYAxisName ? 80.0 : 44.0;
    final left = textDirection == TextDirection.rtl ? 12.0 : yAxisMargin;
    final right = textDirection == TextDirection.rtl ? yAxisMargin : 12.0;
    final bottom = hasXAxisName ? 50.0 : defaultBottom;
    return Rect.fromLTRB(
      left,
      top,
      math.max(left + 1, size.width - right),
      math.max(top + 1, size.height - bottom),
    );
  }

  Rect _horizontalPlot(Size size) {
    final hasYAxisName = yAxisName?.trim().isNotEmpty == true;
    final hasXAxisName = xAxisName?.trim().isNotEmpty == true;
    final categoryMargin = hasYAxisName ? 118.0 : 94.0;
    final left = textDirection == TextDirection.rtl ? 18.0 : categoryMargin;
    final right = textDirection == TextDirection.rtl ? categoryMargin : 18.0;
    return Rect.fromLTRB(
      left,
      12,
      math.max(left + 1, size.width - right),
      math.max(13.0, size.height - (hasXAxisName ? 50 : 26)),
    );
  }

  void _paintAxisNames(Canvas canvas, Rect plot, Size size) {
    final xName = xAxisName?.trim();
    if (xName != null && xName.isNotEmpty) {
      final painter = TextPainter(
        text: TextSpan(
          text: xName,
          style: TextStyle(
            fontFamily: labelFontFamily,
            color: labelColor,
            fontSize: 11,
            fontWeight: FontWeight.w500,
          ),
        ),
        textDirection: textDirection,
        maxLines: 1,
        ellipsis: '…',
      )..layout(maxWidth: math.max(1.0, size.width - 32));
      painter.paint(
        canvas,
        Offset((size.width - painter.width) / 2, plot.bottom + 28),
      );
    }

    final yName = yAxisName?.trim();
    if (yName == null || yName.isEmpty) return;
    final painter = TextPainter(
      text: TextSpan(
        text: yName,
        style: TextStyle(
          fontFamily: labelFontFamily,
          color: labelColor,
          fontSize: 11,
          fontWeight: FontWeight.w500,
        ),
      ),
      textDirection: textDirection,
      maxLines: 1,
      ellipsis: '…',
    )..layout(maxWidth: math.max(1.0, plot.height - 16));
    final isHorizontal = horizontal && chartType == DatabaseChartType.bar;
    final centerX = isHorizontal
        ? textDirection == TextDirection.rtl
            ? size.width - 12
            : 12.0
        : textDirection == TextDirection.rtl
            ? size.width - 8
            : 8.0;
    canvas.save();
    canvas.translate(centerX, plot.center.dy);
    canvas.rotate(-math.pi / 2);
    painter.paint(canvas, Offset(-painter.width / 2, -painter.height / 2));
    canvas.restore();
  }

  void _paintValueLabel(
    Canvas canvas,
    String value,
    Offset anchor, {
    required Size size,
    required double maxWidth,
    bool above = true,
  }) {
    final painter = TextPainter(
      text: TextSpan(
        text: value,
        style: TextStyle(
          fontFamily: labelFontFamily,
          color: labelColor,
          fontSize: 10,
          fontWeight: FontWeight.w500,
          backgroundColor: surfaceColor,
        ),
      ),
      textDirection: textDirection,
      maxLines: 1,
      ellipsis: '…',
    )..layout(maxWidth: math.max(1.0, maxWidth));
    final left = (anchor.dx - painter.width / 2)
        .clamp(0.0, math.max(0.0, size.width - painter.width))
        .toDouble();
    final proposedTop = above ? anchor.dy - painter.height - 3 : anchor.dy + 3;
    final top = proposedTop
        .clamp(0.0, math.max(0.0, size.height - painter.height))
        .toDouble();
    painter.paint(canvas, Offset(left, top));
  }

  void _paintHorizontalBars(Canvas canvas, Size size) {
    final plot = _horizontalPlot(size);
    final (minimum, maximum) = _valueRange();
    double x(double v) {
      final fraction =
          ((v - minimum) / (maximum - minimum)).clamp(0.0, 1.0).toDouble();
      return textDirection == TextDirection.rtl
          ? plot.right - fraction * plot.width
          : plot.left + fraction * plot.width;
    }
    final visibleCategoryIndexes = _categoryLabelIndexes(plot, horizontal: true);
    final visibleSeriesCount = math.max(1, visibleSeriesIndexes.length);
    for (var tick = 0; tick <= 4; tick++) {
      final value = minimum + (maximum - minimum) * tick / 4;
      final dx = x(value);
      if (showGridLines) {
        canvas.drawLine(Offset(dx, plot.top), Offset(dx, plot.bottom), Paint()..color = gridColor.withValues(alpha: .6));
      }
      final text = TextPainter(text: TextSpan(text: formatValue(value), style: TextStyle(fontFamily: labelFontFamily, color: labelColor, fontSize: 10)), textDirection: textDirection)..layout();
      text.paint(canvas, Offset(dx - text.width / 2, plot.bottom + 5));
    }
    for (final reference in referenceLines.where((v) => v >= minimum && v <= maximum)) {
      final dx = x(reference);
      canvas.drawLine(Offset(dx, plot.top), Offset(dx, plot.bottom), Paint()..color = labelColor..strokeWidth = 1.3);
    }
    for (var index = 0; index < points.length; index++) {
      final slot = _categorySlotSize(plot, index, horizontal: true);
      final y = _categoryY(plot, index);
      if (highlighted == index) {
        canvas.drawRect(
          Rect.fromLTWH(plot.left, y - slot / 2, plot.width, slot),
          Paint()..color = labelColor.withValues(alpha: .06),
        );
      }
      if (visibleCategoryIndexes.contains(index)) {
        final label = TextPainter(
          text: TextSpan(
            text: points[index].label,
            style: TextStyle(
              fontFamily: labelFontFamily,
              color: labelColor,
              fontSize: 10,
            ),
          ),
          textDirection: textDirection,
          maxLines: 1,
          ellipsis: '…',
        )..layout(maxWidth: 86);
        final hasYAxisName = yAxisName?.trim().isNotEmpty == true;
        final labelLeft = textDirection == TextDirection.rtl
            ? size.width - (hasYAxisName ? 110 : 90)
            : hasYAxisName
                ? 24.0
                : 4.0;
        label.paint(canvas, Offset(labelLeft, y - label.height / 2));
      }
      for (var visibleIndex = 0;
          visibleIndex < visibleSeriesIndexes.length;
          visibleIndex++) {
        final i = visibleSeriesIndexes[visibleIndex];
        final value = points[index].values[i];
        if (value == null) continue;
        final width = math.min(
          28.0,
          slot * .72 / (stacked ? 1 : visibleSeriesCount),
        );
        final top = y +
            (stacked ? 0 : (visibleIndex - (visibleSeriesCount - 1) / 2) * width) -
            width * .44;
        double startValue = 0;
        if (stacked) {
          for (final previousSeries in visibleSeriesIndexes.take(visibleIndex)) {
            final previous = points[index].values[previousSeries];
            if (previous != null && previous.sign == value.sign) {
              startValue += previous;
            }
          }
        }
        final endValue = startValue + value;
        final rect = Rect.fromLTWH(math.min(x(startValue), x(endValue)), top,
            (x(endValue) - x(startValue)).abs(), width * .88,);
        final baseColor = seriesCount == 1
            ? seriesColors.first ??
                colors[(points[index].colorIndex ?? index) % colors.length]
            : seriesColors[i] ?? colors[i % colors.length];
        final color = colorByValue
            ? _shadeChartValue(
                baseColor,
                value,
                valueRange,
                valueShadeColor,
              )
            : baseColor;
        canvas.drawRRect(RRect.fromRectAndRadius(rect, const Radius.circular(3)), Paint()..color = color);
        if (showValues) {
          final label = TextPainter(
            text: TextSpan(
              text: formatValue(value),
              style: TextStyle(fontFamily: labelFontFamily, color: labelColor, fontSize: 10, fontWeight: FontWeight.w500),
            ),
            textDirection: textDirection,
            maxLines: 1,
            ellipsis: '…',
          )..layout(maxWidth: math.max(1.0, size.width * .28));
          final preferRight = textDirection == TextDirection.rtl
              ? value < 0
              : value >= 0;
          final desiredLeft = preferRight ? rect.right + 4 : rect.left - label.width - 4;
          final left = desiredLeft
              .clamp(0.0, math.max(0.0, size.width - label.width))
              .toDouble();
          label.paint(canvas, Offset(left, rect.center.dy - label.height / 2));
        }
      }
    }
    _paintAxisNames(canvas, plot, size);
  }

  void _paintBars(Canvas canvas, Size size) {
    final plotRect = _verticalPlot(size, top: 16, defaultBottom: 28);
    final (minimum, maximum) = _valueRange();
    _paintGrid(canvas, plotRect, minimum, maximum, size);
    final visibleSeriesCount = math.max(1, visibleSeriesIndexes.length);
    if (highlighted != null && highlighted! >= 0 && highlighted! < points.length) {
      final slotWidth = _categorySlotSize(plotRect, highlighted!);
      canvas.drawRect(Rect.fromLTWH(_categoryX(plotRect, highlighted!) - slotWidth / 2,
        plotRect.top, slotWidth, plotRect.height,), Paint()..color = labelColor.withValues(alpha: .06),);
    }
    for (var index = 0; index < points.length; index++) {
      final centerX = _categoryX(plotRect, index);
      final slotWidth = _categorySlotSize(plotRect, index);
      final barWidth = math.min(
        42.0,
        slotWidth * .76 / (stacked ? 1 : visibleSeriesCount),
      );
      for (var visibleIndex = 0;
          visibleIndex < visibleSeriesIndexes.length;
          visibleIndex++) {
        final series = visibleSeriesIndexes[visibleIndex];
        final value = points[index].values[series];
        if (value == null) continue;
        double startValue = 0;
        if (stacked) {
          for (final previousSeries in visibleSeriesIndexes.take(visibleIndex)) {
            final previous = points[index].values[previousSeries];
            if (previous != null && previous.sign == value.sign) {
              startValue += previous;
            }
          }
        }
        final endValue = startValue + value;
        final startY = _valueY(plotRect, startValue, minimum, maximum);
        final valueY = _valueY(plotRect, endValue, minimum, maximum);
        final offset = stacked
            ? 0.0
            : (visibleIndex - (visibleSeriesCount - 1) / 2) * barWidth *
                (textDirection == TextDirection.rtl ? -1 : 1);
        final rect = Rect.fromLTWH(centerX + offset - barWidth * .44,
          math.min(startY, valueY), barWidth * .88, (startY - valueY).abs(),);
        final baseColor = seriesCount == 1
            ? seriesColors.first ??
                colors[(points[index].colorIndex ?? index) % colors.length]
            : seriesColors[series] ?? colors[series % colors.length];
        final color = colorByValue
            ? _shadeChartValue(
                baseColor,
                value,
                valueRange,
                valueShadeColor,
              )
            : baseColor;
        canvas.drawRRect(RRect.fromRectAndRadius(rect, const Radius.circular(3)),
          Paint()..color = color,);
        if (showValues) {
          _paintValueLabel(
            canvas,
            formatValue(value),
            Offset(rect.center.dx, value >= 0 ? rect.top : rect.bottom),
            size: size,
            maxWidth: math.max(1.0, slotWidth / (stacked ? 1 : visibleSeriesCount)),
            above: value >= 0,
          );
        }
      }
    }
    _paintCategoryLabels(canvas, plotRect);
    _paintAxisNames(canvas, plotRect, size);
  }

  double _categoryX(Rect plot, int index) {
    final dateDomain = _dateAxisDomain;
    final datePosition = points[index].datePosition;
    if (dateDomain != null && datePosition != null) {
      final fraction = ((datePosition - dateDomain.start) /
              (dateDomain.end - dateDomain.start))
          .clamp(0.0, 1.0)
          .toDouble();
      return textDirection == TextDirection.rtl
          ? plot.right - plot.width * fraction
          : plot.left + plot.width * fraction;
    }
    final fraction = (index + .5) / points.length;
    return textDirection == TextDirection.rtl
        ? plot.right - plot.width * fraction : plot.left + plot.width * fraction;
  }

  double _categoryY(Rect plot, int index) {
    final dateDomain = _dateAxisDomain;
    final datePosition = points[index].datePosition;
    if (dateDomain != null && datePosition != null) {
      final fraction = ((datePosition - dateDomain.start) /
              (dateDomain.end - dateDomain.start))
          .clamp(0.0, 1.0)
          .toDouble();
      return plot.top + plot.height * fraction;
    }
    return plot.top + (index + .5) * plot.height / points.length;
  }

  double _categorySlotSize(Rect plot, int index, {bool horizontal = false}) {
    final dateDomain = _dateAxisDomain;
    final point = points[index];
    if (dateDomain == null ||
        point.dateStartPosition == null ||
        point.dateEndPosition == null) {
      return (horizontal ? plot.height : plot.width) / points.length;
    }
    final plotExtent = horizontal ? plot.height : plot.width;
    return math.max(
      1.0,
      plotExtent *
          (point.dateEndPosition! - point.dateStartPosition!) /
          (dateDomain.end - dateDomain.start),
    );
  }

  ({double start, double end})? get _dateAxisDomain {
    if (points.isEmpty) return null;
    final first = points.first;
    final last = points.last;
    if (first.datePosition == null ||
        first.dateStartPosition == null ||
        first.dateEndPosition == null ||
        last.datePosition == null ||
        last.dateStartPosition == null ||
        last.dateEndPosition == null ||
        first.dateStartPosition! >= last.dateEndPosition!) {
      return null;
    }
    return (
      start: first.dateStartPosition!,
      end: last.dateEndPosition!,
    );
  }

  Set<int> _categoryLabelIndexes(Rect plot, {bool horizontal = false}) {
    if (_dateAxisDomain == null || points.length <= 1) {
      final extent = horizontal ? plot.height : plot.width;
      final maxLabels = math.max(2, (extent / (horizontal ? 24 : 72)).floor());
      final stride = math.max(1, (points.length / maxLabels).ceil());
      return {
        for (var index = 0; index < points.length; index++)
          if (index % stride == 0 || index == points.length - 1) index,
      };
    }
    final extent = horizontal ? plot.height : plot.width;
    final maxLabels = math.max(2, (extent / (horizontal ? 24 : 88)).floor());
    final first = points.first.datePosition!;
    final last = points.last.datePosition!;
    final selected = <int>{0, points.length - 1};
    for (var tick = 0; tick < maxLabels; tick++) {
      final target = first + (last - first) * tick / (maxLabels - 1);
      var nearest = 0;
      var distance = double.infinity;
      for (var index = 0; index < points.length; index++) {
        final currentDistance = (points[index].datePosition! - target).abs();
        if (currentDistance < distance) {
          nearest = index;
          distance = currentDistance;
        }
      }
      selected.add(nearest);
    }
    return selected;
  }

  void _paintCategoryLabels(Canvas canvas, Rect plot) {
    final visibleIndexes = _categoryLabelIndexes(plot);
    final width = math.max(1.0, plot.width / math.max(1, visibleIndexes.length));
    for (final index in visibleIndexes) {
      final label = TextPainter(
        text: TextSpan(text: points[index].label, style: TextStyle(fontFamily: labelFontFamily, color: labelColor, fontSize: 10)),
        textDirection: textDirection, maxLines: 1, ellipsis: '…',
      )..layout(maxWidth: math.max(1.0, width - 4));
      final left = (_categoryX(plot, index) - label.width / 2)
          .clamp(plot.left, math.max(plot.left, plot.right - label.width))
          .toDouble();
      label.paint(canvas, Offset(left, plot.bottom + 5));
    }
  }

  void _paintLine(Canvas canvas, Size size) {
    final plotRect = _verticalPlot(size, top: 20, defaultBottom: 28);
    final (minimum, maximum) = _valueRange();
    _paintGrid(canvas, plotRect, minimum, maximum, size);
    final stackedLabelValues = stackedArea
        ? _paintStackedAreaSeries(canvas, plotRect, minimum, maximum)
        : const <int, List<double?>>{};
    if (!stackedArea) {
      for (final series in visibleSeriesIndexes) {
        final color = seriesColors[series] ?? colors[series % colors.length];
        final runs = <List<Offset>>[];
        var run = <Offset>[];
        for (var index = 0; index < points.length; index++) {
          final value = points[index].values[series];
          if (value == null) {
            if (run.isNotEmpty) runs.add(run);
            run = <Offset>[];
            continue;
          }
          run.add(
            Offset(
              _categoryX(plotRect, index),
              _valueY(plotRect, value, minimum, maximum),
            ),
          );
        }
        if (run.isNotEmpty) runs.add(run);
        for (final pointsInRun in runs) {
          if (gradientArea && pointsInRun.length > 1) {
            final area = Path()
              ..moveTo(
                pointsInRun.first.dx,
                _valueY(plotRect, 0, minimum, maximum),
              )
              ..lineTo(pointsInRun.first.dx, pointsInRun.first.dy);
            _appendLinePath(area, pointsInRun);
            area
              ..lineTo(
                pointsInRun.last.dx,
                _valueY(plotRect, 0, minimum, maximum),
              )
              ..close();
            canvas.save();
            canvas.clipRect(plotRect);
            canvas.drawPath(
              area,
              Paint()
                ..shader = LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    color.withValues(alpha: .3),
                    color.withValues(alpha: .015),
                  ],
                ).createShader(plotRect)
                ..style = PaintingStyle.fill,
            );
            canvas.restore();
          }
          if (pointsInRun.length == 1) {
            canvas.drawCircle(pointsInRun.single, 3.5, Paint()..color = color);
          } else {
            final path = Path()
              ..moveTo(pointsInRun.first.dx, pointsInRun.first.dy);
            _appendLinePath(path, pointsInRun);
            canvas.save();
            canvas.clipRect(plotRect);
            canvas.drawPath(
              path,
              Paint()
                ..color = color
                ..style = PaintingStyle.stroke
                ..strokeWidth = 2.5
                ..strokeCap = StrokeCap.round
                ..strokeJoin = StrokeJoin.round,
            );
            for (final dot in pointsInRun) {
              canvas.drawCircle(dot, 3.5, Paint()..color = color);
            }
            canvas.restore();
          }
        }
      }
    }
    if (showValues) {
      for (final series in visibleSeriesIndexes) {
        for (var index = 0; index < points.length; index++) {
          final value = points[index].values[series];
          if (value == null) continue;
          final stackedValues = stackedLabelValues[series];
          final labelValue = stackedArea
              ? (stackedValues == null ? null : stackedValues[index])
              : value;
          if (labelValue == null) continue;
          _paintValueLabel(
            canvas,
            formatValue(value),
            Offset(
              _categoryX(plotRect, index),
              _valueY(plotRect, labelValue, minimum, maximum),
            ),
            size: size,
            maxWidth: math.max(1.0, plotRect.width / points.length * .9),
            above: series.isEven,
          );
        }
      }
    }
    _paintCategoryLabels(canvas, plotRect);
    _paintAxisNames(canvas, plotRect, size);
  }

  Map<int, List<double?>> _paintStackedAreaSeries(
    Canvas canvas,
    Rect plotRect,
    double minimum,
    double maximum,
  ) {
    final positiveTotals = List<double>.filled(points.length, 0);
    final negativeTotals = List<double>.filled(points.length, 0);
    final hasAnyValueAtIndex = [
      for (var index = 0; index < points.length; index++)
        visibleSeriesIndexes.any((series) =>
            series < points[index].values.length &&
            points[index].values[series] != null,),
    ];
    final labelValues = <int, List<double?>>{};
    for (final series in visibleSeriesIndexes) {
      final color = seriesColors[series] ?? colors[series % colors.length];
      final runs = <List<(Offset, Offset)>>[];
      var run = <(Offset, Offset)>[];
      final seriesLabels = List<double?>.filled(points.length, null);
      for (var index = 0; index < points.length; index++) {
        if (!hasAnyValueAtIndex[index]) {
          if (run.isNotEmpty) runs.add(run);
          run = <(Offset, Offset)>[];
          continue;
        }

        final value = series < points[index].values.length
            ? points[index].values[series]
            : null;
        final positiveBase = positiveTotals[index];
        final negativeBase = negativeTotals[index];
        late final double lowerValue;
        late final double upperValue;
        if (value == null) {
          lowerValue = positiveBase;
          upperValue = positiveBase;
        } else if (value >= 0) {
          lowerValue = positiveBase;
          upperValue = positiveBase + value;
          positiveTotals[index] = upperValue;
          seriesLabels[index] = (lowerValue + upperValue) / 2;
        } else {
          upperValue = negativeBase;
          lowerValue = negativeBase + value;
          negativeTotals[index] = lowerValue;
          seriesLabels[index] = (lowerValue + upperValue) / 2;
        }
        run.add((
          Offset(
            _categoryX(plotRect, index),
            _valueY(plotRect, upperValue, minimum, maximum),
          ),
          Offset(
            _categoryX(plotRect, index),
            _valueY(plotRect, lowerValue, minimum, maximum),
          ),
        ),);
      }
      if (run.isNotEmpty) runs.add(run);
      labelValues[series] = seriesLabels;

      for (final bands in runs) {
        final upper = [for (final band in bands) band.$1];
        final lower = [for (final band in bands) band.$2];
        if (upper.length == 1) {
          canvas.drawCircle(upper.single, 3.5, Paint()..color = color);
          continue;
        }
        final area = Path()..moveTo(upper.first.dx, upper.first.dy);
        _appendLinePath(area, upper);
        area.lineTo(lower.last.dx, lower.last.dy);
        _appendLinePath(area, lower.reversed.toList());
        area.close();
        final outline = Path()..moveTo(upper.first.dx, upper.first.dy);
        _appendLinePath(outline, upper);
        canvas.save();
        canvas.clipRect(plotRect);
        canvas.drawPath(
          area,
          Paint()
            ..color = color.withValues(alpha: .28)
            ..style = PaintingStyle.fill,
        );
        canvas.drawPath(
          outline,
          Paint()
            ..color = color
            ..style = PaintingStyle.stroke
            ..strokeWidth = 2
            ..strokeCap = StrokeCap.round
            ..strokeJoin = StrokeJoin.round,
        );
        canvas.restore();
      }
    }
    return labelValues;
  }

  void _appendLinePath(Path path, List<Offset> pointsInRun) {
    if (pointsInRun.length < 2) return;
    for (var index = 0; index < pointsInRun.length - 1; index++) {
      final first = pointsInRun[index];
      final second = pointsInRun[index + 1];
      if (!smoothLine || pointsInRun.length < 3) {
        path.lineTo(second.dx, second.dy);
        continue;
      }
      final previous = pointsInRun[math.max(0, index - 1).toInt()];
      final next = pointsInRun[
        math.min(pointsInRun.length - 1, index + 2).toInt()
      ];
      final control1 = Offset(
        first.dx + (second.dx - previous.dx) / 6,
        first.dy + (second.dy - previous.dy) / 6,
      );
      final control2 = Offset(
        second.dx - (next.dx - first.dx) / 6,
        second.dy - (next.dy - first.dy) / 6,
      );
      path.cubicTo(
        control1.dx,
        control1.dy,
        control2.dx,
        control2.dy,
        second.dx,
        second.dy,
      );
    }
  }

  void _paintDonut(Canvas canvas, Size size) {
    final side = math.min(size.width, size.height) * .78;
    final rect = Rect.fromCenter(
      center: Offset(size.width / 2, size.height / 2),
      width: side,
      height: side,
    );
    final total = chartDonutTotal([
      for (final index in visibleDonutPointIndexes)
        points[index].values.first,
    ]);
    if (total <= 0) return;
    final strokeWidth = side * (1 - donutHoleSize.holeRatio) /
        (1 + donutHoleSize.holeRatio);
    var startAngle = -math.pi / 2;
    for (final index in visibleDonutPointIndexes) {
      final value = math.max(points[index].values.first ?? 0.0, 0.0);
      final sweep = math.pi * 2 * value / total;
      canvas.drawArc(
        rect,
        startAngle,
        sweep,
        false,
        Paint()
          ..color = donutCategoryColors[points[index].categoryKey] ??
              colors[(points[index].colorIndex ?? index) % colors.length]
          ..style = PaintingStyle.stroke
          ..strokeWidth = strokeWidth
          ..strokeCap = StrokeCap.butt,
      );
      final share = chartDonutShare(value, total);
      final label = switch (donutDataLabelMode) {
        DatabaseChartDonutDataLabelMode.none => null,
        DatabaseChartDonutDataLabelMode.category => points[index].label,
        DatabaseChartDonutDataLabelMode.value => formatValue(value),
        DatabaseChartDonutDataLabelMode.percentage =>
          share == null ? null : formatPercent(share),
        DatabaseChartDonutDataLabelMode.categoryAndValue =>
          '${points[index].label} · ${formatValue(value)}',
        DatabaseChartDonutDataLabelMode.categoryAndPercentage =>
          share == null ? null : '${points[index].label} · ${formatPercent(share)}',
      };
      if (label != null && label.isNotEmpty) {
        _paintDonutPercentageLabel(
          canvas,
          center: rect.center,
          radius: side / 2,
          startAngle: startAngle,
          sweep: sweep,
          ringThickness: strokeWidth,
          label: label,
        );
      }
      startAngle += sweep;
    }
    if (showDonutTotalInCenter) {
      final label = TextPainter(
        text: TextSpan(
          text: formatValue(total),
          style: TextStyle(
            fontFamily: labelFontFamily,
            color: donutLabelColor,
            fontSize: math.min(18.0, side * .12),
            fontWeight: FontWeight.w600,
          ),
        ),
        textDirection: textDirection,
        maxLines: 1,
        ellipsis: '…',
      )..layout(maxWidth: math.max(1.0, side * donutHoleSize.holeRatio - 12));
      label.paint(
        canvas,
        Offset(rect.center.dx - label.width / 2, rect.center.dy - label.height / 2),
      );
    }
  }

  void _paintDonutPercentageLabel(
    Canvas canvas, {
    required Offset center,
    required double radius,
    required double startAngle,
    required double sweep,
    required double ringThickness,
    required String label,
  }) {
    const fontWeight = FontWeight.w600;
    final textDirection = this.textDirection;
    TextPainter measureAt(double fontSize) => TextPainter(
          text: TextSpan(
            text: label,
            style: TextStyle(
              fontFamily: labelFontFamily,
              color: donutLabelColor,
              fontSize: fontSize,
              fontWeight: fontWeight,
            ),
          ),
          textDirection: textDirection,
        )..layout();
    const maxFontSize = 10.0;
    final measured = measureAt(maxFontSize);
    final suggestedFontSize = chartDonutLabelFontSize(
      sweepRadians: sweep,
      radius: radius,
      ringThickness: ringThickness,
      labelWidthAtMaxFontSize: measured.width,
      labelHeightAtMaxFontSize: measured.height,
    );
    if (suggestedFontSize == null) return;
    TextPainter? textPainter;
    double? fontSize;
    for (var candidate = suggestedFontSize;
        candidate >= 8;
        candidate -= .5) {
      final candidatePainter =
          candidate == maxFontSize ? measured : measureAt(candidate);
      if (chartDonutLabelFits(
        sweepRadians: sweep,
        radius: radius,
        ringThickness: ringThickness,
        labelWidth: candidatePainter.width,
        labelHeight: candidatePainter.height,
      )) {
        textPainter = candidatePainter;
        fontSize = candidate;
        break;
      }
    }
    if (textPainter == null || fontSize == null) return;

    final outlinePainter = TextPainter(
      text: TextSpan(
        text: label,
        style: TextStyle(
          fontFamily: labelFontFamily,
          foreground: Paint()
            ..style = PaintingStyle.stroke
            ..strokeWidth = fontSize * .25
            ..color = surfaceColor,
          fontSize: fontSize,
          fontWeight: fontWeight,
        ),
      ),
      textDirection: textDirection,
    )..layout();
    final angle = startAngle + sweep / 2;
    final labelCenter = center + Offset(math.cos(angle), math.sin(angle)) * radius;
    final offset = Offset(
      labelCenter.dx - textPainter.width / 2,
      labelCenter.dy - textPainter.height / 2,
    );
    outlinePainter.paint(canvas, offset);
    textPainter.paint(canvas, offset);
  }

  @override
  bool shouldRepaint(covariant _DatabaseChartPainter oldDelegate) =>
      oldDelegate.axisMin != axisMin || oldDelegate.axisMax != axisMax || oldDelegate.referenceLines != referenceLines ||
      oldDelegate.showValues != showValues || oldDelegate.horizontal != horizontal || oldDelegate.highlighted != highlighted || oldDelegate.points != points ||
      oldDelegate.seriesCount != seriesCount ||
      oldDelegate.visibleSeriesIndexes != visibleSeriesIndexes ||
      oldDelegate.visibleDonutPointIndexes != visibleDonutPointIndexes ||
      oldDelegate.textDirection != textDirection ||
      oldDelegate.labelFontFamily != labelFontFamily ||
      oldDelegate.chartType != chartType ||
      oldDelegate.stackedArea != stackedArea ||
      oldDelegate.donutHoleSize != donutHoleSize ||
      oldDelegate.colorByValue != colorByValue ||
      oldDelegate.valueRange != valueRange ||
      oldDelegate.valueShadeColor != valueShadeColor ||
      oldDelegate.donutDataLabelMode != donutDataLabelMode ||
      oldDelegate.donutCategoryColors != donutCategoryColors ||
      oldDelegate.seriesColors != seriesColors ||
      oldDelegate.xAxisName != xAxisName ||
      oldDelegate.yAxisName != yAxisName ||
      oldDelegate.showGridLines != showGridLines ||
      oldDelegate.smoothLine != smoothLine ||
      oldDelegate.gradientArea != gradientArea ||
      oldDelegate.showDonutTotalInCenter != showDonutTotalInCenter ||
      oldDelegate.colors != colors ||
      oldDelegate.gridColor != gridColor ||
      oldDelegate.labelColor != labelColor ||
      oldDelegate.donutLabelColor != donutLabelColor ||
      oldDelegate.surfaceColor != surfaceColor ||
      oldDelegate.formatValue != formatValue ||
      oldDelegate.formatPercent != formatPercent;
}

class _ChartRowsDialog extends StatefulWidget {
  const _ChartRowsDialog({required this.title, required this.count,
    required this.fields, required this.rows, required this.read,});
  final String title;
  final int count;
  final List<FieldInfo> fields;
  final List<RowInfo> rows;
  final Future<String> Function(RowInfo, FieldInfo) read;
  @override
  State<_ChartRowsDialog> createState() => _ChartRowsDialogState();
}
class _ChartRowsDialogState extends State<_ChartRowsDialog> {
  int _limit = 20;
  final _reads = <String, Future<String>>{};
  @override
  Widget build(BuildContext context) {
    final spacing = AppFlowyTheme.of(context).spacing;
    const columnWidth = 160.0;
    final viewportWidth = math.min(
      560.0,
      MediaQuery.sizeOf(context).width - 48,
    );
    final tableWidth = math.max(
      viewportWidth,
      widget.fields.length * columnWidth,
    );
    return AlertDialog(
      title: Text('databaseChart.rowsDialogTitle'.tr(args: [
        widget.title,
        NumberFormat.decimalPattern(
          Localizations.localeOf(context).toString(),
        ).format(widget.count),
      ],),),
      content: SizedBox(
        width: viewportWidth,
        height: math.max(
          180,
          math.min(420, MediaQuery.sizeOf(context).height - 180),
        ).toDouble(),
        child: widget.fields.isEmpty
            ? Center(child: Text('databaseChart.noDrilldownFields'.tr()))
            : SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: SizedBox(
                  width: tableWidth,
                  child: Column(
                    children: [
                      Row(
                        children: [
                          for (final field in widget.fields)
                            SizedBox(
                              width: columnWidth,
                              child: Padding(
                                padding: EdgeInsetsDirectional.only(
                                  end: spacing.s,
                                ),
                                child: Text(
                                  field.name,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: Theme.of(context).textTheme.bodySmall,
                                ),
                              ),
                            ),
                        ],
                      ),
                      const Divider(),
                      Expanded(
                        child: ListView.separated(
                          itemCount: math.min(_limit, widget.rows.length),
                          separatorBuilder: (context, index) =>
                              const Divider(height: 1),
                          itemBuilder: (context, index) {
                            final row = widget.rows[index];
                            return Padding(
                              padding: EdgeInsets.symmetric(
                                vertical: spacing.xs,
                              ),
                              child: Row(
                                children: [
                                  for (final field in widget.fields)
                                    SizedBox(
                                      width: columnWidth,
                                      child: Padding(
                                        padding:
                                            EdgeInsetsDirectional.only(
                                          end: spacing.s,
                                        ),
                                        child: FutureBuilder<String>(
                                          future: _reads.putIfAbsent(
                                            '${row.rowId}:${field.id}',
                                            () => widget.read(row, field),
                                          ),
                                          builder: (context, state) => Text(
                                            state.hasError
                                                ? 'databaseChart.rowReadFailed'
                                                    .tr()
                                                : state.data ?? '…',
                                            maxLines: 2,
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                        ),
                                      ),
                                    ),
                                ],
                              ),
                            );
                          },
                        ),
                      ),
                      if (_limit < widget.rows.length)
                        TextButton(
                          onPressed: () => setState(() => _limit += 20),
                          child: Text('databaseChart.showMore'.tr()),
                        ),
                    ],
                  ),
                ),
              ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: Text('databaseChart.close'.tr()),
        ),
      ],
    );
  }
}

class _DonutCategoryColorPicker extends StatefulWidget {
  const _DonutCategoryColorPicker({
    required this.categoryLabel,
    required this.selectedColor,
    required this.automaticColor,
    required this.visibleColor,
    required this.onSelected,
  });

  final String categoryLabel;
  final DatabaseChartDonutCategoryColor selectedColor;
  final Color automaticColor;
  final Color visibleColor;
  final ValueChanged<DatabaseChartDonutCategoryColor> onSelected;

  @override
  State<_DonutCategoryColorPicker> createState() =>
      _DonutCategoryColorPickerState();
}

class _DonutCategoryColorPickerState
    extends State<_DonutCategoryColorPicker> {
  final _popoverController = AFPopoverController();

  @override
  void dispose() {
    _popoverController.dispose();
    super.dispose();
  }

  Color _colorFor(
    DatabaseChartDonutCategoryColor color,
    ColorScheme colorScheme,
  ) =>
      _resolveChartColorName(color.name, colorScheme, context) ??
      widget.automaticColor;

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    final colorScheme = Theme.of(context).colorScheme;
    return AFPopover(
      controller: _popoverController,
      padding: EdgeInsets.zero,
      decoration: const BoxDecoration(),
      popover: (_) => AFMenu(
        width: 200,
        children: [
          for (final color in DatabaseChartDonutCategoryColor.values)
            AFTextMenuItem(
              selected: color == widget.selectedColor,
              leading: Icon(
                Icons.circle,
                size: 14,
                color: _colorFor(color, colorScheme),
              ),
              title: _donutCategoryColorLabel(color),
              trailing: color == widget.selectedColor
                  ? Icon(
                      Icons.check,
                      size: 16,
                      color: theme.iconColorScheme.primary,
                    )
                  : null,
              onTap: () {
                _popoverController.hide();
                widget.onSelected(color);
              },
            ),
        ],
      ),
      child: IconButton(
        tooltip: 'databaseChart.donutCategoryColor'
            .tr(args: [widget.categoryLabel]),
        constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
        padding: EdgeInsets.zero,
        onPressed: _popoverController.toggle,
        icon: Icon(Icons.circle, size: 14, color: widget.visibleColor),
      ),
    );
  }
}

class _ChartSeriesColorPicker extends StatefulWidget {
  const _ChartSeriesColorPicker({
    required this.seriesLabel,
    required this.selectedColor,
    required this.selectedCustomColor,
    required this.automaticColor,
    required this.visibleColor,
    required this.colorByValue,
    required this.onSelected,
    required this.onCustomSelected,
  });

  final String seriesLabel;
  final DatabaseChartSeriesColor? selectedColor;
  final String? selectedCustomColor;
  final Color automaticColor;
  final Color visibleColor;
  final bool colorByValue;
  final ValueChanged<DatabaseChartSeriesColor> onSelected;
  final ValueChanged<String> onCustomSelected;

  @override
  State<_ChartSeriesColorPicker> createState() =>
      _ChartSeriesColorPickerState();
}

class _ChartSeriesColorPickerState extends State<_ChartSeriesColorPicker> {
  final _popoverController = AFPopoverController();

  @override
  void dispose() {
    _popoverController.dispose();
    super.dispose();
  }

  Color _colorFor(
    DatabaseChartSeriesColor color,
    ColorScheme colorScheme,
  ) =>
      _resolveChartColorName(color.name, colorScheme, context) ??
      widget.automaticColor;

  Future<void> _showCustomColorDialog() async {
    var input = widget.selectedCustomColor ?? '';
    var showError = false;
    final selected = await showDatabaseFeatureDialog<String>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, update) {
          final normalized = normalizeChartCustomColor(input);
          final preview = _chartCustomSeriesColor(normalized);
          final colors = Theme.of(context).colorScheme;
          return AlertDialog(
            title: Text(
              'databaseChart.seriesColorCustomTitle'
                  .tr(args: [widget.seriesLabel]),
            ),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextFormField(
                  initialValue: input,
                  autofocus: true,
                  autocorrect: false,
                  enableSuggestions: false,
                  maxLength: 40,
                  textDirection: TextDirection.ltr,
                  textAlign: TextAlign.left,
                  decoration: InputDecoration(
                    labelText: 'databaseChart.seriesColorInput'.tr(),
                    hintText: 'databaseChart.seriesColorFormatHint'.tr(),
                    helperText: 'databaseChart.seriesColorFormats'.tr(),
                    errorText: normalized == null &&
                            (showError || input.trim().isNotEmpty)
                        ? 'databaseChart.invalidSeriesColor'.tr()
                        : null,
                  ),
                  onChanged: (value) => update(() => input = value),
                ),
                if (preview != null) ...[
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Container(
                        width: 32,
                        height: 32,
                        decoration: BoxDecoration(
                          color: preview,
                          borderRadius: BorderRadius.circular(6),
                          border: Border.all(color: colors.outlineVariant),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        normalized!,
                        textDirection: TextDirection.ltr,
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                              color: colors.onSurfaceVariant,
                            ),
                      ),
                    ],
                  ),
                ],
                if (widget.colorByValue) ...[
                  const SizedBox(height: 12),
                  Text(
                    'databaseChart.seriesColorValueRangeHint'.tr(),
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: colors.onSurfaceVariant,
                        ),
                  ),
                ],
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context),
                child: Text('databaseChart.cancel'.tr()),
              ),
              FilledButton(
                onPressed: () {
                  if (normalized == null) {
                    update(() => showError = true);
                    return;
                  }
                  Navigator.pop(context, normalized);
                },
                child: Text('databaseChart.save'.tr()),
              ),
            ],
          );
        },
      ),
    );
    if (!mounted || selected == null) return;
    widget.onCustomSelected(selected);
  }

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    final colorScheme = Theme.of(context).colorScheme;
    return AFPopover(
      controller: _popoverController,
      padding: EdgeInsets.zero,
      decoration: const BoxDecoration(),
      popover: (_) => AFMenu(
        width: 250,
        children: [
          for (final color in DatabaseChartSeriesColor.values)
            AFTextMenuItem(
              selected: widget.selectedCustomColor == null &&
                  color == widget.selectedColor,
              leading: Icon(
                Icons.square_rounded,
                size: 14,
                color: _colorFor(color, colorScheme),
              ),
              title: _seriesColorLabel(color),
              trailing: widget.selectedCustomColor == null &&
                      color == widget.selectedColor
                  ? Icon(
                      Icons.check,
                      size: 16,
                      color: theme.iconColorScheme.primary,
                    )
                  : null,
              onTap: () {
                _popoverController.hide();
                widget.onSelected(color);
              },
            ),
          AFTextMenuItem(
            selected: widget.selectedCustomColor != null,
            leading: Icon(
              Icons.square_rounded,
              size: 14,
              color: _chartCustomSeriesColor(widget.selectedCustomColor) ??
                  widget.visibleColor,
            ),
            title: 'databaseChart.seriesColorCustom'.tr(),
            trailing: widget.selectedCustomColor != null
                ? Icon(
                    Icons.check,
                    size: 16,
                    color: theme.iconColorScheme.primary,
                  )
                : null,
            onTap: () {
              _popoverController.hide();
              unawaited(_showCustomColorDialog());
            },
          ),
          if (widget.colorByValue)
            Padding(
              padding: const EdgeInsetsDirectional.fromSTEB(12, 6, 12, 10),
              child: Text(
                'databaseChart.seriesColorValueRangeHint'.tr(),
                style: theme.textStyle.caption.standard(
                  color: theme.textColorScheme.secondary,
                ),
              ),
            ),
        ],
      ),
      child: IconButton(
        tooltip: 'databaseChart.seriesColor'.tr(args: [widget.seriesLabel]),
        constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
        padding: EdgeInsets.zero,
        onPressed: _popoverController.toggle,
        icon: Icon(
          Icons.square_rounded,
          size: 14,
          color: widget.visibleColor,
        ),
      ),
    );
  }
}
