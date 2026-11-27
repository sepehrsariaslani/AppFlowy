import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;

import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/row/row_cache.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/domain/cell_listener.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/shared/flowy_error_page.dart';
import 'package:appflowy/shared/date/localized_date_picker.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_backend/log.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:shamsi_date/shamsi_date.dart';

class ChartPage extends StatefulWidget {
  const ChartPage({
    super.key,
    required this.view,
    required this.databaseController,
    this.shrinkWrap = false,
  });

  final ViewPB view;
  final DatabaseController databaseController;
  final bool shrinkWrap;

  @override
  State<ChartPage> createState() => _ChartPageState();
}

class _ChartPageState extends State<ChartPage> {
  late final GridBloc _gridBloc = GridBloc(
    view: widget.view,
    databaseController: widget.databaseController,
    shrinkWrapped: widget.shrinkWrap,
  )..add(const GridEvent.initial());

  late ChartViewSettings _settings;
  final Map<String, Map<String, Object?>> _cellValuesByRowId = {};
  final Map<String, CellListener> _cellListeners = {};
  String? _loadSignature;
  int _loadGeneration = 0;
  bool _isLoadingChartData = false;
  bool _isSavingSettings = false;
  GridState? _latestState;
  Timer? _chartRefreshTimer;

  @override
  void initState() {
    super.initState();
    _settings = ChartViewSettings.fromExtra(widget.view.extra);
  }

  @override
  void dispose() {
    _chartRefreshTimer?.cancel();
    for (final listener in _cellListeners.values) {
      unawaited(listener.stop());
    }
    _cellListeners.clear();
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
      child: BlocConsumer<GridBloc, GridState>(
        listener: _onGridStateChanged,
        builder: (context, state) => state.loadingState.map(
          idle: (_) => const SizedBox.shrink(),
          loading: (_) => const Center(
            child: CircularProgressIndicator.adaptive(),
          ),
          finish: (result) => result.successOrFail.fold(
            (_) => _buildChartView(context, state),
            (error) => Center(child: AppFlowyErrorPage(error: error)),
          ),
        ),
      ),
    );
  }

  Widget _buildChartView(BuildContext context, GridState state) {
    final groupFields = _groupFields(state.fields);
    final numberFields = state.fields
        .where((field) => field.fieldType == FieldType.Number)
        .toList();
    final isNumber = _settings.chartType == DatabaseChartType.number;
    final groupField = isNumber ? null : _effectiveGroupField(groupFields);
    final valueField = _effectiveValueField(numberFields);
    final editable = context.watch<PageAccessLevelBloc>().state.isEditable &&
        !_isSavingSettings;
    final points = groupField == null
        ? const <_ChartPoint>[]
        : _buildPoints(
            context,
            state,
            groupField,
            valueField,
          );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _buildToolbar(
          groupFields,
          numberFields,
          groupField,
          valueField,
          editable: editable,
        ),
        if (groupField?.fieldType == FieldType.DateTime)
          Padding(
            padding: const EdgeInsetsDirectional.fromSTEB(16, 0, 16, 8),
            child: Text(
              'databaseChart.dateBucketHint'.tr(),
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ),
        if (isNumber)
          widget.shrinkWrap
              ? SizedBox(height: 220, child: _buildNumber(context, state, valueField))
              : Expanded(child: _buildNumber(context, state, valueField))
        else if (groupField == null)
          _buildEmptyConfiguration(context, groupFields.isEmpty)
        else if (widget.shrinkWrap)
          SizedBox(height: 380, child: _buildPlot(context, points))
        else
          Expanded(child: _buildPlot(context, points)),
      ],
    );
  }

  Widget _buildToolbar(
    List<FieldInfo> groupFields,
    List<FieldInfo> numberFields,
    FieldInfo? groupField,
    FieldInfo? valueField, {
    required bool editable,
  }) {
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
                              _settings.copyWith(groupByFieldId: fieldId),
                            ),
                          );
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
                          ));
                        }
                      }
                    : null,
              ),
            ),
          ],
          const SizedBox(width: 10),
          SizedBox(
            width: 190,
            child: DropdownButtonFormField<String?>(
              value: valueField?.id,
              isExpanded: true,
              decoration: InputDecoration(
                labelText: 'databaseChart.value'.tr(),
                isDense: true,
                border: const OutlineInputBorder(),
              ),
              items: [
                DropdownMenuItem<String?>(
                  child: Text('databaseChart.countRecords'.tr()),
                ),
                ...numberFields.map(
                  (field) => DropdownMenuItem<String?>(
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
                      unawaited(
                        _saveSettings(
                          fieldId == null
                              ? _settings.copyWith(clearValueFieldId: true)
                              : _settings.copyWith(valueFieldId: fieldId),
                        ),
                      );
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
                          ));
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

  Widget _buildNumber(
    BuildContext context,
    GridState state,
    FieldInfo? valueField,
  ) {
    final accumulator = _ChartAccumulator();
    if (valueField == null) {
      for (final _ in state.rowInfos) {
        accumulator.add(1);
      }
    } else {
      for (final row in state.rowInfos) {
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
            if (valueField != null && (_isLoadingChartData || _isSavingSettings))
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

  Widget _buildPlot(BuildContext context, List<_ChartPoint> points) {
    if (points.isEmpty && !_isLoadingChartData) {
      return Center(child: Text('databaseChart.empty'.tr()));
    }

    final donutIncompatible = _settings.chartType == DatabaseChartType.donut &&
        (points.any((point) => point.value < 0) ||
            !points.any((point) => point.value > 0));
    final chartType =
        donutIncompatible ? DatabaseChartType.bar : _settings.chartType;
    final colors = _chartColors(Theme.of(context).colorScheme);
    final numberFormat = NumberFormat.decimalPattern(
      Localizations.localeOf(context).toString(),
    );
    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(20, 8, 20, 20),
      child: Column(
        children: [
          if (_isLoadingChartData) const LinearProgressIndicator(minHeight: 2),
          if (donutIncompatible && points.isNotEmpty)
            Text(
              'databaseChart.donutIncompatible'.tr(),
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodySmall,
            ),
          Expanded(
            child: LayoutBuilder(
              builder: (context, constraints) => CustomPaint(
                size: Size(constraints.maxWidth, constraints.maxHeight),
                painter: _DatabaseChartPainter(
                  points: points,
                  chartType: chartType,
                  colors: colors,
                  gridColor: Theme.of(context).dividerColor,
                  labelColor: Theme.of(context).hintColor,
                  textDirection: Directionality.of(context),
                  formatValue: numberFormat.format,
                ),
              ),
            ),
          ),
          const SizedBox(height: 12),
          _buildLegend(context, points, colors),
        ],
      ),
    );
  }

  Widget _buildLegend(
    BuildContext context,
    List<_ChartPoint> points,
    List<Color> colors,
  ) {
    final numberFormat = NumberFormat.decimalPattern(
      Localizations.localeOf(context).toString(),
    );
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
                Container(
                  width: 10,
                  height: 10,
                  decoration: BoxDecoration(
                    color: colors[index % colors.length],
                    borderRadius: BorderRadius.circular(3),
                  ),
                ),
                const SizedBox(width: 6),
                Flexible(
                  child: Text(
                    '${points[index].label}: ${numberFormat.format(points[index].value)}',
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

  List<FieldInfo> _groupFields(List<FieldInfo> fields) => fields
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
    FieldInfo? valueField,
  ) {
    final totals = <String, _ChartAccumulator>{};
    final dateOrder = <String, int>{};
    final isDate = groupField.fieldType == FieldType.DateTime;
    final aggregation = valueField == null
        ? DatabaseChartAggregation.countValues
        : _settings.aggregation;
    for (final row in state.rowInfos) {
      final values = _cellValuesByRowId[row.rowId];
      if (values == null) continue;
      final category = values[groupField.id];
      final List<String> labels;
      if (isDate) {
        final bucket = _dateCategory(context, category);
        if (bucket == null) continue;
        dateOrder[bucket.label] = bucket.order;
        labels = [bucket.label];
      } else {
        labels = _categoryLabels(category, groupField.fieldType);
      }
      final metric =
          valueField == null ? 1.0 : _parseNumber(values[valueField.id]);
      for (final label in labels) {
        final accumulator = totals.putIfAbsent(label, _ChartAccumulator.new);
        if (metric != null) accumulator.add(metric);
      }
    }

    final sorted = totals.entries
        .where((entry) => entry.value.value(aggregation) != null)
        .toList();
    if (isDate) {
      sorted.sort((left, right) =>
          dateOrder[left.key]!.compareTo(dateOrder[right.key]!));
    } else if (_settings.chartType != DatabaseChartType.line) {
      sorted.sort((left, right) => right.value.value(aggregation)!
          .compareTo(left.value.value(aggregation)!));
    }
    _ChartPoint point(MapEntry<String, _ChartAccumulator> entry) =>
        _ChartPoint(entry.key, entry.value.value(aggregation)!);
    if (sorted.length <= 10) return sorted.map(point).toList();
    // Time charts must not combine unrelated periods into a synthetic point.
    if (isDate) return sorted.skip(sorted.length - 10).map(point).toList();

    // Merge raw statistics, not displayed averages or extrema.
    final other = _ChartAccumulator();
    for (final entry in sorted.skip(9)) {
      other.merge(entry.value);
    }
    final otherValue = other.value(aggregation);
    return [
      ...sorted.take(9).map(point),
      if (otherValue != null)
        _ChartPoint('databaseChart.other'.tr(), otherValue),
    ];
  }

  ({String label, int order})? _dateCategory(
    BuildContext context,
    Object? value,
  ) {
    if (value is! DateCellDataPB || !value.hasTimestamp()) return null;
    final date = DateTime.fromMillisecondsSinceEpoch(
      value.timestamp.toInt() * 1000,
    );
    final isPersian = context.locale.languageCode == 'fa';
    final locale = context.locale.toLanguageTag();
    final numbers = NumberFormat('0', locale);
    try {
      if (isPersian) {
        final jalali = Jalali.fromDateTime(date);
        final year = numbers.format(jalali.year);
        return switch (_settings.dateBucket) {
          DatabaseChartDateBucket.day => (
              label: formatAppFlowyDate(context, date),
              order: jalali.year * 10000 + jalali.month * 100 + jalali.day,
            ),
          DatabaseChartDateBucket.month => (
              label: '${jalali.formatter.mN} $year',
              order: jalali.year * 100 + jalali.month,
            ),
          DatabaseChartDateBucket.year => (label: year, order: jalali.year),
        };
      }
      return switch (_settings.dateBucket) {
        DatabaseChartDateBucket.day => (
            label: formatAppFlowyDate(context, date),
            order: date.year * 10000 + date.month * 100 + date.day,
          ),
        DatabaseChartDateBucket.month => (
            label: DateFormat.yMMM(locale).format(date),
            order: date.year * 100 + date.month,
          ),
        DatabaseChartDateBucket.year => (
            label: DateFormat.y(locale).format(date),
            order: date.year,
          ),
      };
    } catch (_) {
      return null;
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

  double? _parseNumber(Object? value) {
    if (value is num) {
      return value.isFinite ? value.toDouble() : null;
    }
    if (value is! String) return null;
    final normalized = value.trim().replaceAll(',', '');
    if (normalized.isEmpty) return null;
    final number = double.tryParse(normalized);
    return number != null && number.isFinite ? number : null;
  }

  Future<Object?> _loadCell(RowInfo row, FieldInfo field) async {
    final cellContext = CellContext(fieldId: field.id, rowId: row.rowId);
    final cached = _gridBloc.rowCache.cellCache.get<Object>(cellContext);
    if (cached != null) return cached;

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
            FieldType.RichText || FieldType.Number => utf8.decode(cell.data),
            _ => utf8.decode(cell.data),
          };
          _gridBloc.rowCache.cellCache.insert(cellContext, parsed);
          return parsed;
        } catch (_) {
          return null;
        }
      },
      (_) => null,
    );
  }

  void _onGridStateChanged(BuildContext context, GridState state) {
    _latestState = state;
    state.loadingState.whenOrNull(
      finish: (result) {
        result.fold((_) => _loadChartData(state), (_) {});
      },
    );
  }

  void _loadChartData(GridState state) {
    final groupFields = _groupFields(state.fields);
    final isNumber = _settings.chartType == DatabaseChartType.number;
    final groupField = isNumber ? null : _effectiveGroupField(groupFields);
    if (groupField == null && !isNumber) {
      _loadGeneration++;
      _cellValuesByRowId.clear();
      _loadSignature = null;
      _clearCellListeners();
      if (mounted) setState(() => _isLoadingChartData = false);
      return;
    }
    final numberFields = state.fields
        .where((field) => field.fieldType == FieldType.Number)
        .toList();
    final valueField = _effectiveValueField(numberFields);
    _syncCellListeners(state, groupField, valueField);
    final signature = [
      _settings.chartType.name,
      groupField?.id ?? '',
      valueField?.id ?? '',
      state.fields.map((field) => field.id).join(','),
      state.reason.runtimeType.toString(),
      identityHashCode(state.reason).toString(),
      state.rowInfos.map((row) => row.rowId).join(','),
    ].join('|');
    if (signature == _loadSignature) return;

    _loadSignature = signature;
    final generation = ++_loadGeneration;
    _cellValuesByRowId.clear();
    if (groupField == null && valueField == null) {
      if (mounted) setState(() => _isLoadingChartData = false);
      return;
    }
    if (mounted) {
      setState(() => _isLoadingChartData = true);
    }
    unawaited(_loadChartRows(state, groupField, valueField, generation));
  }

  Future<void> _loadChartRows(
    GridState state,
    FieldInfo? groupField,
    FieldInfo? valueField,
    int generation,
  ) async {
    final rows = state.rowInfos;
    for (var start = 0; start < rows.length; start += 16) {
      final end = math.min(start + 16, rows.length);
      final batch = rows.sublist(start, end);
      final results = await Future.wait(
        batch.map((row) async {
          final groupValue =
              groupField == null ? null : await _loadCell(row, groupField);
          final metricValue =
              valueField == null ? null : await _loadCell(row, valueField);
          return (
            rowId: row.rowId,
            values: <String, Object?>{
              if (groupField != null) groupField.id: groupValue,
              if (valueField != null) valueField.id: metricValue,
            },
          );
        }),
      );
      if (!mounted || generation != _loadGeneration) return;
      setState(() {
        for (final result in results) {
          _cellValuesByRowId[result.rowId] = result.values;
        }
      });
    }
    if (mounted && generation == _loadGeneration) {
      setState(() => _isLoadingChartData = false);
    }
  }

  void _syncCellListeners(
    GridState state,
    FieldInfo? groupField,
    FieldInfo? valueField,
  ) {
    final expected = <String, CellContext>{};
    final fields = [
      if (groupField != null) groupField,
      if (valueField != null) valueField,
    ];
    for (final row in state.rowInfos) {
      for (final field in fields) {
        final cellContext = CellContext(fieldId: field.id, rowId: row.rowId);
        expected['${row.rowId}:${field.id}'] = cellContext;
      }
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
              (_) => _scheduleCellRefresh(cellContext),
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

  void _scheduleCellRefresh(CellContext cellContext) {
    if (!mounted) return;
    _gridBloc.rowCache.cellCache.remove(cellContext);
    _chartRefreshTimer?.cancel();
    _chartRefreshTimer = Timer(const Duration(milliseconds: 120), () {
      final state = _latestState;
      if (!mounted || state == null) return;
      _loadSignature = null;
      _loadChartData(state);
    });
  }

  Future<void> _saveSettings(ChartViewSettings nextSettings) async {
    if (_isSavingSettings) return;
    if (nextSettings.chartType == _settings.chartType &&
        nextSettings.aggregation == _settings.aggregation &&
        nextSettings.dateBucket == _settings.dateBucket &&
        nextSettings.groupByFieldId == _settings.groupByFieldId &&
        nextSettings.valueFieldId == _settings.valueFieldId) {
      return;
    }
    final previousSettings = _settings;
    setState(() {
      _isSavingSettings = true;
      _settings = nextSettings;
      _loadSignature = null;
    });
    final result = await ViewBackendService.updateViewExtra(
      viewId: widget.view.id,
      update: (extra) {
        extra[appFlowyDatabaseViewKindKey] = appFlowyChartViewKind;
        final stored = extra[appFlowyChartViewSettingsKey];
        final merged = stored is Map
            ? Map<String, dynamic>.from(stored)
            : <String, dynamic>{};
        merged.addAll(nextSettings.toJson());
        if (nextSettings.groupByFieldId == null) {
          merged.remove('group_by_field_id');
        }
        if (nextSettings.valueFieldId == null) {
          merged.remove('value_field_id');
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
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('databaseChart.saveFailed'.tr())),
        );
      },
    );
  }

  String _chartTypeLabel(DatabaseChartType type) => switch (type) {
        DatabaseChartType.bar => 'databaseChart.bar'.tr(),
        DatabaseChartType.line => 'databaseChart.line'.tr(),
        DatabaseChartType.donut => 'databaseChart.donut'.tr(),
        DatabaseChartType.number => 'databaseChart.number'.tr(),
      };

  List<Color> _chartColors(ColorScheme scheme) => [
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

class _ChartPoint {
  const _ChartPoint(this.label, this.value);

  final String label;
  final double value;
}

class _DatabaseChartPainter extends CustomPainter {
  const _DatabaseChartPainter({
    required this.points,
    required this.chartType,
    required this.colors,
    required this.gridColor,
    required this.labelColor,
    required this.textDirection,
    required this.formatValue,
  });

  final List<_ChartPoint> points;
  final DatabaseChartType chartType;
  final List<Color> colors;
  final Color gridColor;
  final Color labelColor;
  final TextDirection textDirection;
  final String Function(num) formatValue;

  @override
  void paint(Canvas canvas, Size size) {
    if (points.isEmpty) return;
    switch (chartType) {
      case DatabaseChartType.bar:
        _paintBars(canvas, size);
      case DatabaseChartType.line:
        _paintLine(canvas, size);
      case DatabaseChartType.donut:
        _paintDonut(canvas, size);
      case DatabaseChartType.number:
        break;
    }
  }

  (double, double) _valueRange() {
    final values = points.map((point) => point.value);
    final minimum = math.min(0.0, values.reduce(math.min)).toDouble();
    var maximum = math.max(0.0, values.reduce(math.max)).toDouble();
    if (minimum == maximum) maximum = minimum + 1;
    return (minimum, maximum);
  }

  double _valueY(Rect plotRect, double value, double minimum, double maximum) {
    final fraction = (value - minimum) / (maximum - minimum);
    return plotRect.bottom - plotRect.height * fraction;
  }

  void _paintGrid(
    Canvas canvas,
    Rect plotRect,
    double minimum,
    double maximum,
  ) {
    final paint = Paint()
      ..color = gridColor.withValues(alpha: .72)
      ..strokeWidth = 1;
    final labelStyle = TextStyle(
      color: labelColor,
      fontSize: 11,
      fontWeight: FontWeight.w400,
    );
    for (var index = 0; index <= 4; index++) {
      final fraction = index / 4;
      final y = plotRect.bottom - plotRect.height * fraction;
      canvas.drawLine(
        Offset(plotRect.left, y),
        Offset(plotRect.right, y),
        paint,
      );
      final label = TextPainter(
        text: TextSpan(
          text: formatValue(minimum + (maximum - minimum) * fraction),
          style: labelStyle,
        ),
        textDirection: textDirection,
      )..layout();
      final labelX = textDirection == TextDirection.rtl
          ? plotRect.right + 8
          : plotRect.left - label.width - 8;
      label.paint(canvas, Offset(labelX, y - 7));
    }
  }

  void _paintBars(Canvas canvas, Size size) {
    final left = textDirection == TextDirection.rtl ? 12.0 : 44.0;
    final right = textDirection == TextDirection.rtl ? 44.0 : 12.0;
    const top = 16.0;
    const bottom = 16.0;
    final plotRect = Rect.fromLTRB(
      left,
      top,
      math.max(left + 1, size.width - right),
      math.max(top + 1, size.height - bottom),
    );
    final (minimum, maximum) = _valueRange();
    _paintGrid(canvas, plotRect, minimum, maximum);
    final slotWidth = plotRect.width / points.length;
    final barWidth = math.min(42.0, slotWidth * .58);
    final zeroY = _valueY(plotRect, 0, minimum, maximum);
    for (var index = 0; index < points.length; index++) {
      final valueY = _valueY(plotRect, points[index].value, minimum, maximum);
      final centerX = textDirection == TextDirection.rtl
          ? plotRect.right - slotWidth * (index + .5)
          : plotRect.left + slotWidth * (index + .5);
      final rect = Rect.fromLTWH(
        centerX - barWidth / 2,
        math.min(zeroY, valueY),
        barWidth,
        (zeroY - valueY).abs(),
      );
      canvas.drawRRect(
        RRect.fromRectAndRadius(rect, const Radius.circular(6)),
        Paint()..color = colors[index % colors.length],
      );
    }
  }

  void _paintLine(Canvas canvas, Size size) {
    final left = textDirection == TextDirection.rtl ? 12.0 : 44.0;
    final right = textDirection == TextDirection.rtl ? 44.0 : 12.0;
    const top = 20.0;
    const bottom = 20.0;
    final plotRect = Rect.fromLTRB(
      left,
      top,
      math.max(left + 1, size.width - right),
      math.max(top + 1, size.height - bottom),
    );
    final (minimum, maximum) = _valueRange();
    _paintGrid(canvas, plotRect, minimum, maximum);
    final pointsOnChart = <Offset>[];
    for (var index = 0; index < points.length; index++) {
      final progress = points.length == 1 ? .5 : index / (points.length - 1);
      final x = textDirection == TextDirection.rtl
          ? plotRect.right - plotRect.width * progress
          : plotRect.left + plotRect.width * progress;
      final y = _valueY(plotRect, points[index].value, minimum, maximum);
      pointsOnChart.add(Offset(x, y));
    }
    if (pointsOnChart.length > 1) {
      final path = Path()
        ..moveTo(pointsOnChart.first.dx, pointsOnChart.first.dy);
      for (final point in pointsOnChart.skip(1)) {
        path.lineTo(point.dx, point.dy);
      }
      canvas.drawPath(
        path,
        Paint()
          ..color = colors.first
          ..style = PaintingStyle.stroke
          ..strokeWidth = 3
          ..strokeCap = StrokeCap.round
          ..strokeJoin = StrokeJoin.round,
      );
    }
    for (var index = 0; index < pointsOnChart.length; index++) {
      canvas.drawCircle(
        pointsOnChart[index],
        5,
        Paint()..color = colors[index % colors.length],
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
    final total = points.fold<double>(
      0,
      (sum, point) => sum + math.max(point.value, 0),
    );
    if (total <= 0) return;
    var startAngle = -math.pi / 2;
    for (var index = 0; index < points.length; index++) {
      final sweep = math.pi * 2 * math.max(points[index].value, 0) / total;
      canvas.drawArc(
        rect,
        startAngle,
        sweep,
        false,
        Paint()
          ..color = colors[index % colors.length]
          ..style = PaintingStyle.stroke
          ..strokeWidth = side * .2
          ..strokeCap = StrokeCap.butt,
      );
      startAngle += sweep;
    }
  }

  @override
  bool shouldRepaint(covariant _DatabaseChartPainter oldDelegate) =>
      oldDelegate.points != points ||
      oldDelegate.chartType != chartType ||
      oldDelegate.colors != colors ||
      oldDelegate.gridColor != gridColor ||
      oldDelegate.labelColor != labelColor;
}
