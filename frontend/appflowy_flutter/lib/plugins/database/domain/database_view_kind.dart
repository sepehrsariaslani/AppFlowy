import 'dart:convert';

import 'package:appflowy/plugins/database/domain/chart_donut_category_colors.dart';
import 'package:appflowy/plugins/database/domain/chart_donut_category_order.dart';
import 'package:appflowy/plugins/database/domain/chart_filter.dart';
import 'package:appflowy/plugins/database/domain/chart_series_colors.dart';
import 'package:appflowy/plugins/database/domain/list_checkbox_tint.dart';

import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';

const appFlowyDatabaseViewKindKey = 'appflowy_database_view_kind';
const appFlowyGalleryViewKind = 'gallery';
const appFlowyListViewKind = 'list';
const appFlowyFeedViewKind = 'feed';
const appFlowyFeedViewSettingsKey = 'appflowy_feed_view_settings';
const appFlowyTimelineViewKind = 'timeline';
const appFlowyChartViewKind = 'chart';
const appFlowyMapViewKind = 'map';
const appFlowyDashboardViewKind = 'dashboard';
const appFlowyDashboardViewSettingsKey = 'appflowy_dashboard_view_settings';
const appFlowyGalleryViewSettingsKey = 'appflowy_gallery_view_settings';
const appFlowyListViewSettingsKey = 'appflowy_list_view_settings';
const appFlowyTimelineViewSettingsKey = 'appflowy_timeline_view_settings';
const appFlowyChartViewSettingsKey = 'appflowy_chart_view_settings';
const appFlowyMapViewSettingsKey = 'appflowy_map_view_settings';

enum DatabaseChartType { bar, line, donut, number }

enum DatabaseChartAggregation { sum, average, minimum, maximum, countValues }

enum DatabaseChartDateBucket { day, month, year }

enum DatabaseChartDonutHoleSize { small, medium, large }

enum DatabaseChartDonutPalette { primary, secondary, tertiary }

enum DatabaseChartHeight {
  small,
  medium,
  large,
  extraLarge;

  double get pixels => switch (this) {
        DatabaseChartHeight.small => 280,
        DatabaseChartHeight.medium => 380,
        DatabaseChartHeight.large => 480,
        DatabaseChartHeight.extraLarge => 560,
      };
}

const int databaseChartMaxVisibleGroups = 200;
// Match the documented maximum of 50 subgroup series. When more values exist,
// the last slot is reserved for the aggregated Other series.
const int databaseChartMaxVisibleSubgroups = 50;
// Four metrics (the main value and three additional metrics) can each have 50
// subgroup series.
const int databaseChartMaxHiddenSeries = 200;

enum DatabaseChartDonutDataLabelMode {
  none,
  category,
  value,
  percentage,
  categoryAndValue,
  categoryAndPercentage,
}

DateTime? _chartDateOnly(DateTime? value) => value == null
    ? null
    : DateTime(value.year, value.month, value.day);

extension DatabaseChartDonutPaletteOffset on DatabaseChartDonutPalette {
  int get colorOffset => switch (this) {
        DatabaseChartDonutPalette.primary => 0,
        DatabaseChartDonutPalette.secondary => 2,
        DatabaseChartDonutPalette.tertiary => 1,
      };
}

extension DatabaseChartDonutHoleSizeRatio on DatabaseChartDonutHoleSize {
  double get holeRatio => switch (this) {
        DatabaseChartDonutHoleSize.small => .5,
        DatabaseChartDonutHoleSize.medium => 2 / 3,
        DatabaseChartDonutHoleSize.large => .8,
      };
}

class ChartMetric {
  const ChartMetric(this.fieldId, this.aggregation);

  final String fieldId;
  final DatabaseChartAggregation aggregation;

  Map<String, Object?> toJson() => {
        'field_id': fieldId,
        'aggregation': aggregation.name,
      };

  static ChartMetric? fromJson(Object? value) {
    if (value is! Map || value['field_id'] is! String) return null;
    final fieldId = value['field_id'] as String;
    if (fieldId.isEmpty) return null;
    return ChartMetric(
        fieldId,
        DatabaseChartAggregation.values.firstWhere(
          (candidate) => candidate.name == value['aggregation'],
          orElse: () => DatabaseChartAggregation.sum,
        ),);
  }
}

class ChartViewSettings {
  const ChartViewSettings({
    this.groupByFieldId,
    this.subgroupByFieldId,
    this.dateRangeStart,
    this.dateRangeEnd,
    this.dateRangeValid = true,
    this.valueFieldId,
    this.chartType = DatabaseChartType.bar,
    this.aggregation = DatabaseChartAggregation.sum,
    this.dateBucket = DatabaseChartDateBucket.month,
    this.donutHoleSize = DatabaseChartDonutHoleSize.medium,
    this.donutPalette = DatabaseChartDonutPalette.primary,
    this.donutCategoryOrder = const [],
    this.donutCategoryColors = const {},
    this.seriesColors = const {},
    this.customSeriesColors = const {},
    this.hiddenSeriesKeys = const [],
    this.hiddenGroupKeys = const [],
    this.chartHeight = DatabaseChartHeight.medium,
    this.xAxisName,
    this.yAxisName,
    this.showGridLines = true,
    this.donutDataLabelMode = DatabaseChartDonutDataLabelMode.percentage,
    this.showDonutTotalInCenter = false,
    this.smoothLine = false,
    this.gradientArea = false,
    this.colorByValue = false,
    this.cumulative = false,
    this.stacked = false,
    this.stackedArea = false,
    this.additionalMetrics = const [],
    this.filters = const ChartFilterSettings(),
    this.horizontal = false,
    this.omitZero = false,
    this.sort = 'value_desc',
    this.axisMin,
    this.axisMax,
    this.referenceLines = const [],
    this.showValues = false,
    this.showLegend = true,
  });

  factory ChartViewSettings.fromExtra(String rawExtra) {
    try {
      final decoded = rawExtra.isEmpty ? const {} : jsonDecode(rawExtra);
      if (decoded is! Map) return const ChartViewSettings();
      final settings = decoded[appFlowyChartViewSettingsKey];
      return ChartViewSettings.fromJson(settings);
    } on FormatException {
      return const ChartViewSettings();
    }
  }

  factory ChartViewSettings.fromJson(Object? settings) {
    if (settings == null) return const ChartViewSettings();
    if (settings is! Map) {
      // A malformed settings payload may contain an unreadable date range.
      // Do not turn it into an unbounded chart by silently using defaults.
      return const ChartViewSettings(dateRangeValid: false);
    }
    final groupByFieldId = settings['group_by_field_id'];
    final subgroupByFieldId = settings['subgroup_by_field_id'];
    final rawDateRangeStart = settings['date_range_start'];
    final rawDateRangeEnd = settings['date_range_end'];
    final dateRangeStart = rawDateRangeStart is String
        ? chartFilterDate(rawDateRangeStart)
        : null;
    final dateRangeEnd = rawDateRangeEnd is String
        ? chartFilterDate(rawDateRangeEnd)
        : null;
    final dateRangeValid =
        (rawDateRangeStart == null || dateRangeStart != null) &&
            (rawDateRangeEnd == null || dateRangeEnd != null) &&
            (dateRangeStart == null ||
                dateRangeEnd == null ||
                !dateRangeStart.isAfter(dateRangeEnd));
    final valueFieldId = settings['value_field_id'];
    final chartType = DatabaseChartType.values.firstWhere(
      (candidate) => candidate.name == settings['chart_type'],
      orElse: () => DatabaseChartType.bar,
    );
    final rawMetrics = settings['additional_metrics'];
    final metrics = <ChartMetric>[];
    if (rawMetrics is List) {
      final seen = <String>{if (valueFieldId is String) valueFieldId};
      for (final item in rawMetrics) {
        final metric = ChartMetric.fromJson(item);
        if (metric != null && seen.add(metric.fieldId)) metrics.add(metric);
        if (metrics.length == 3) break;
      }
    }
    return ChartViewSettings(
      additionalMetrics: List.unmodifiable(metrics),
      filters: ChartFilterSettings.fromJson(settings['filters']),
      horizontal: settings['horizontal'] == true,
      axisMin: _finite(settings['axis_min']),
      axisMax: _finite(settings['axis_max']),
      referenceLines: settings['reference_lines'] is List ? (settings['reference_lines'] as List).map(_finite).whereType<double>().take(8).toList() : const [],
      showValues: settings['show_values'] == true,
      showLegend: settings['show_legend'] != false,
      omitZero: settings['omit_zero'] == true,
      sort: const {'value_desc', 'value_asc', 'label_asc', 'label_desc', 'manual'}.contains(settings['sort']) ? settings['sort'] as String : (chartType == DatabaseChartType.line ? 'manual' : 'value_desc'),
      groupByFieldId: groupByFieldId is String ? groupByFieldId : null,
      subgroupByFieldId:
          subgroupByFieldId is String ? subgroupByFieldId : null,
      dateRangeStart: dateRangeStart,
      dateRangeEnd: dateRangeEnd,
      dateRangeValid: dateRangeValid,
      valueFieldId: valueFieldId is String ? valueFieldId : null,
      chartType: chartType,
      aggregation: DatabaseChartAggregation.values.firstWhere(
        (candidate) => candidate.name == settings['aggregation'],
        orElse: () => DatabaseChartAggregation.sum,
      ),
      dateBucket: DatabaseChartDateBucket.values.firstWhere(
        (candidate) => candidate.name == settings['date_bucket'],
        orElse: () => DatabaseChartDateBucket.month,
      ),
      donutHoleSize: DatabaseChartDonutHoleSize.values.firstWhere(
        (candidate) => candidate.name == settings['donut_hole_size'],
        orElse: () => DatabaseChartDonutHoleSize.medium,
      ),
      donutPalette: DatabaseChartDonutPalette.values.firstWhere(
        (candidate) => candidate.name == settings['donut_palette'],
        orElse: () => DatabaseChartDonutPalette.primary,
      ),
      donutCategoryOrder: parseDonutCategoryOrder(
        settings['donut_category_order'],
      ),
      donutCategoryColors: parseDonutCategoryColors(
        settings['donut_category_colors'],
      ),
      seriesColors: parseChartSeriesColors(settings['series_colors']),
      customSeriesColors:
          parseCustomChartSeriesColors(settings['series_custom_colors']),
      hiddenSeriesKeys: _parseStringList(
        settings['hidden_series_keys'],
        limit: databaseChartMaxHiddenSeries,
      ),
      hiddenGroupKeys: _parseStringList(
        settings['hidden_group_keys'] ??
            settings['hidden_donut_category_keys'],
        limit: databaseChartMaxVisibleGroups,
      ),
      chartHeight: DatabaseChartHeight.values.firstWhere(
        (candidate) => candidate.name == settings['chart_height'],
        orElse: () => DatabaseChartHeight.medium,
      ),
      xAxisName: _nonEmptyString(settings['x_axis_name']),
      yAxisName: _nonEmptyString(settings['y_axis_name']),
      showGridLines: settings['show_grid_lines'] != false,
      donutDataLabelMode: DatabaseChartDonutDataLabelMode.values.firstWhere(
        (candidate) => candidate.name == settings['donut_data_label_mode'],
        orElse: () => DatabaseChartDonutDataLabelMode.percentage,
      ),
      showDonutTotalInCenter:
          settings['show_donut_total_in_center'] == true,
      smoothLine: settings['smooth_line'] == true,
      gradientArea: settings['gradient_area'] == true,
      colorByValue: settings['color_by_value'] == true,
      cumulative: settings['cumulative'] == true,
      stacked: settings['stacked'] == true && settings['cumulative'] != true,
      stackedArea: settings['stacked_area'] == true &&
          settings['cumulative'] != true,
    );
  }

  final String? groupByFieldId;
  final String? subgroupByFieldId;
  final DateTime? dateRangeStart;
  final DateTime? dateRangeEnd;
  final bool dateRangeValid;
  final String? valueFieldId;
  final DatabaseChartType chartType;
  final DatabaseChartAggregation aggregation;
  final DatabaseChartDateBucket dateBucket;
  final DatabaseChartDonutHoleSize donutHoleSize;
  final DatabaseChartDonutPalette donutPalette;
  final List<String> donutCategoryOrder;
  final Map<String, DatabaseChartDonutCategoryColor> donutCategoryColors;
  final Map<String, DatabaseChartSeriesColor> seriesColors;
  final Map<String, String> customSeriesColors;
  final List<String> hiddenSeriesKeys;
  final List<String> hiddenGroupKeys;
  final DatabaseChartHeight chartHeight;
  final String? xAxisName;
  final String? yAxisName;
  final bool showGridLines;
  final DatabaseChartDonutDataLabelMode donutDataLabelMode;
  final bool showDonutTotalInCenter;
  final bool smoothLine;
  final bool gradientArea;
  final bool colorByValue;
  final bool cumulative;
  final bool stacked;
  final bool stackedArea;
  final List<ChartMetric> additionalMetrics;
  final ChartFilterSettings filters;
  final bool horizontal;
  final bool omitZero;
  final String sort;
  final double? axisMin;
  final double? axisMax;
  final List<double> referenceLines;
  final bool showValues;
  final bool showLegend;

  static double? _finite(Object? value) =>
      value is num && value.isFinite ? value.toDouble() : null;

  static String? _nonEmptyString(Object? value) =>
      value is String && value.trim().isNotEmpty ? value.trim() : null;

  ChartViewSettings copyWith({
    String? groupByFieldId,
    bool clearGroupByFieldId = false,
    String? subgroupByFieldId,
    bool clearSubgroupByFieldId = false,
    DateTime? dateRangeStart,
    bool clearDateRangeStart = false,
    DateTime? dateRangeEnd,
    bool clearDateRangeEnd = false,
    String? valueFieldId,
    bool clearValueFieldId = false,
    DatabaseChartType? chartType,
    DatabaseChartAggregation? aggregation,
    DatabaseChartDateBucket? dateBucket,
    DatabaseChartDonutHoleSize? donutHoleSize,
    DatabaseChartDonutPalette? donutPalette,
    List<String>? donutCategoryOrder,
    Map<String, DatabaseChartDonutCategoryColor>? donutCategoryColors,
    Map<String, DatabaseChartSeriesColor>? seriesColors,
    Map<String, String>? customSeriesColors,
    List<String>? hiddenSeriesKeys,
    List<String>? hiddenGroupKeys,
    DatabaseChartHeight? chartHeight,
    String? xAxisName,
    bool clearXAxisName = false,
    String? yAxisName,
    bool clearYAxisName = false,
    bool? showGridLines,
    DatabaseChartDonutDataLabelMode? donutDataLabelMode,
    bool? showDonutTotalInCenter,
    bool? smoothLine,
    bool? gradientArea,
    bool? colorByValue,
    bool? cumulative,
    bool? stacked,
    bool? stackedArea,
    List<ChartMetric>? additionalMetrics,
    ChartFilterSettings? filters,
    bool? horizontal,
    bool? omitZero,
    String? sort,
    double? axisMin,
    double? axisMax,
    bool clearAxisMin = false,
    bool clearAxisMax = false,
    List<double>? referenceLines,
    bool? showValues,
    bool? showLegend,
  }) =>
      ChartViewSettings(
        groupByFieldId:
            clearGroupByFieldId ? null : groupByFieldId ?? this.groupByFieldId,
        subgroupByFieldId: clearSubgroupByFieldId
            ? null
            : subgroupByFieldId ?? this.subgroupByFieldId,
        dateRangeStart: clearDateRangeStart
            ? null
            : _chartDateOnly(dateRangeStart ?? this.dateRangeStart),
        dateRangeEnd: clearDateRangeEnd
            ? null
            : _chartDateOnly(dateRangeEnd ?? this.dateRangeEnd),
        dateRangeValid: (() {
          final nextStart = clearDateRangeStart
              ? null
              : _chartDateOnly(dateRangeStart ?? this.dateRangeStart);
          final nextEnd = clearDateRangeEnd
              ? null
              : _chartDateOnly(dateRangeEnd ?? this.dateRangeEnd);
          final rangeChanged = clearDateRangeStart ||
              clearDateRangeEnd ||
              dateRangeStart != null ||
              dateRangeEnd != null;
          if (!rangeChanged) return dateRangeValid;
          return nextStart == null ||
              nextEnd == null ||
              !nextStart.isAfter(nextEnd);
        })(),
        valueFieldId:
            clearValueFieldId ? null : valueFieldId ?? this.valueFieldId,
        chartType: chartType ?? this.chartType,
        aggregation: aggregation ?? this.aggregation,
        dateBucket: dateBucket ?? this.dateBucket,
        donutHoleSize: donutHoleSize ?? this.donutHoleSize,
        donutPalette: donutPalette ?? this.donutPalette,
        donutCategoryOrder: donutCategoryOrder ?? this.donutCategoryOrder,
        donutCategoryColors: donutCategoryColors ?? this.donutCategoryColors,
        seriesColors: seriesColors ?? this.seriesColors,
        customSeriesColors: customSeriesColors ?? this.customSeriesColors,
        hiddenSeriesKeys: hiddenSeriesKeys ?? this.hiddenSeriesKeys,
        hiddenGroupKeys: hiddenGroupKeys ?? this.hiddenGroupKeys,
        chartHeight: chartHeight ?? this.chartHeight,
        xAxisName: clearXAxisName ? null : xAxisName ?? this.xAxisName,
        yAxisName: clearYAxisName ? null : yAxisName ?? this.yAxisName,
        showGridLines: showGridLines ?? this.showGridLines,
        donutDataLabelMode:
            donutDataLabelMode ?? this.donutDataLabelMode,
        showDonutTotalInCenter:
            showDonutTotalInCenter ?? this.showDonutTotalInCenter,
        smoothLine: smoothLine ?? this.smoothLine,
        gradientArea: gradientArea ?? this.gradientArea,
        colorByValue: colorByValue ?? this.colorByValue,
        cumulative: cumulative ?? this.cumulative,
        stacked: stacked ?? this.stacked,
        stackedArea: stackedArea ?? this.stackedArea,
        additionalMetrics: additionalMetrics ?? this.additionalMetrics,
        filters: filters ?? this.filters,
        horizontal: horizontal ?? this.horizontal,
        omitZero: omitZero ?? this.omitZero,
        sort: sort ?? this.sort,
        axisMin: clearAxisMin ? null : axisMin ?? this.axisMin,
        axisMax: clearAxisMax ? null : axisMax ?? this.axisMax,
        referenceLines: referenceLines ?? this.referenceLines,
        showValues: showValues ?? this.showValues,
        showLegend: showLegend ?? this.showLegend,
      );

  Map<String, Object?> toJson() => {
        if (groupByFieldId != null) 'group_by_field_id': groupByFieldId,
        if (subgroupByFieldId != null)
          'subgroup_by_field_id': subgroupByFieldId,
        if (dateRangeStart != null)
          'date_range_start': chartDateString(dateRangeStart!),
        if (dateRangeEnd != null)
          'date_range_end': chartDateString(dateRangeEnd!),
        if (valueFieldId != null) 'value_field_id': valueFieldId,
        'chart_type': chartType.name,
        'aggregation': aggregation.name,
        'date_bucket': dateBucket.name,
        'donut_hole_size': donutHoleSize.name,
        'donut_palette': donutPalette.name,
        if (donutCategoryOrder.isNotEmpty)
          'donut_category_order': donutCategoryOrder,
        if (donutCategoryColors.isNotEmpty)
          'donut_category_colors': {
            for (final entry in donutCategoryColors.entries)
              entry.key: entry.value.name,
          },
        if (seriesColors.isNotEmpty)
          'series_colors': {
            for (final entry in seriesColors.entries)
              entry.key: entry.value.name,
          },
        if (customSeriesColors.isNotEmpty)
          'series_custom_colors': {
            for (final entry in customSeriesColors.entries.take(
                  maxChartSeriesColorOverrides,
                ))
              entry.key: entry.value,
          },
        if (hiddenSeriesKeys.isNotEmpty)
          'hidden_series_keys':
              hiddenSeriesKeys.take(databaseChartMaxHiddenSeries).toList(),
        if (hiddenGroupKeys.isNotEmpty)
          'hidden_group_keys':
              hiddenGroupKeys.take(databaseChartMaxVisibleGroups).toList(),
        'chart_height': chartHeight.name,
        if (xAxisName != null) 'x_axis_name': xAxisName,
        if (yAxisName != null) 'y_axis_name': yAxisName,
        'show_grid_lines': showGridLines,
        'donut_data_label_mode': donutDataLabelMode.name,
        'show_donut_total_in_center': showDonutTotalInCenter,
        'smooth_line': smoothLine,
        'gradient_area': gradientArea,
        'color_by_value': colorByValue,
        'cumulative': cumulative,
        'stacked': stacked,
        'stacked_area': stackedArea,
        'additional_metrics': additionalMetrics.map((metric) => metric.toJson()).toList(),
        'filters': filters.toJson(),
        'horizontal': horizontal,
        'omit_zero': omitZero,
        'sort': sort,
        'axis_min': axisMin,
        'axis_max': axisMax,
        'reference_lines': referenceLines,
        'show_values': showValues,
        'show_legend': showLegend,
      };
}

List<String> _parseStringList(Object? value, {required int limit}) {
  if (value is! List) return const [];
  final result = <String>{};
  for (final item in value) {
    if (item is String && item.trim().isNotEmpty) {
      result.add(item);
      if (result.length == limit) break;
    }
  }
  return List.unmodifiable(result);
}

String chartDatabaseViewExtra() => jsonEncode({
      appFlowyDatabaseViewKindKey: appFlowyChartViewKind,
      appFlowyChartViewSettingsKey: const ChartViewSettings().toJson(),
    });

/// Each widget has its own persistent identity, chart settings and width.
class DashboardCardSettings {
  const DashboardCardSettings({
    required this.id,
    required this.title,
    required this.chart,
    this.wide = false,
    this.height = 380,
    this.linkedView = false,
    this.sourceViewId,
  });
  final String id;
  final String title;
  final ChartViewSettings chart;
  final bool wide;
  final double height;
  final bool linkedView;

  /// Null is the dashboard's own view (legacy cards keep their source).
  final String? sourceViewId;

  static DashboardCardSettings? fromJson(Object? raw) {
    if (raw is! Map ||
        raw['id'] is! String ||
        raw['title'] is! String ||
        raw['chart'] is! Map) {
      return null;
    }
    final id = raw['id'] as String;
    final source = raw['source_view_id'];
    if (id.isEmpty || (source != null && (source is! String || source.isEmpty))) {
      return null;
    }
    return DashboardCardSettings(
      sourceViewId: source as String?,
      id: id,
      title: raw['title'] as String,
      chart: ChartViewSettings.fromJson(raw['chart']),
      wide: raw['wide'] == true,
      linkedView: raw['linked_view'] == true,
      height: raw['height'] is num && (raw['height'] as num).isFinite
          ? (raw['height'] as num).clamp(240, 720).toDouble()
          : 380,
    );
  }

  DashboardCardSettings copyWith(
          {String? title,
          ChartViewSettings? chart,
          bool? wide,
          double? height,
          bool? linkedView,
          String? sourceViewId,
          bool clearSource = false,}) =>
      DashboardCardSettings(
          id: id,
          title: title ?? this.title,
          chart: chart ?? this.chart,
          wide: wide ?? this.wide,
          height: height ?? this.height,
          linkedView: linkedView ?? this.linkedView,
          sourceViewId: clearSource ? null : sourceViewId ?? this.sourceViewId,);

  Map<String, Object?> toJson() => {
        'id': id,
        'title': title,
        'chart': chart.toJson(),
        'wide': wide,
        'height': height,
        'linked_view': linkedView,
        if (sourceViewId != null) 'source_view_id': sourceViewId,
      };
}

class DashboardViewSettings {
  factory DashboardViewSettings.fromExtra(String raw) {
    if (raw.isEmpty) return const DashboardViewSettings();
    final extra = jsonDecode(raw);
    if (extra is! Map) throw const FormatException('Invalid view metadata');
    return DashboardViewSettings.fromJson(
        extra[appFlowyDashboardViewSettingsKey],);
  }

  factory DashboardViewSettings.fromJson(Object? raw) {
    if (raw == null) return const DashboardViewSettings();
    if (raw is! Map || raw['cards'] is! List) {
      throw const FormatException('Invalid dashboard metadata');
    }
    final cards = <DashboardCardSettings>[];
    final seen = <String>{};
    for (final item in raw['cards'] as List) {
      final card = DashboardCardSettings.fromJson(item);
      if (card == null || !seen.add(card.id)) {
        throw const FormatException('Invalid dashboard card');
      }
      cards.add(card);
    }
    // Never truncate saved data. The limit applies only to new cards.
    return DashboardViewSettings(cards: List.unmodifiable(cards));
  }

  const DashboardViewSettings({this.cards = const []});
  static const maxCards = 12;
  final List<DashboardCardSettings> cards;

  Map<String, Object?> toJson() => {
        'cards': cards.map((card) => card.toJson()).toList(),
      };
}

String dashboardDatabaseViewExtra() => jsonEncode({
      appFlowyDatabaseViewKindKey: appFlowyDashboardViewKind,
      appFlowyDashboardViewSettingsKey: const DashboardViewSettings().toJson(),
    });

bool isDashboardDatabaseView(ViewPB view) =>
    _hasDatabaseViewKind(view, appFlowyDashboardViewKind);

enum GalleryCardSize { small, medium, large }

enum GalleryPreviewMode { none, cover, content, image }

enum DatabasePageOpenMode { center, side, fullPage }

List<DatabasePageOpenMode> galleryListOpenModes({required bool isMobile}) =>
    isMobile
        ? const [DatabasePageOpenMode.center, DatabasePageOpenMode.fullPage]
        : DatabasePageOpenMode.values;

class GalleryViewSettings {
  const GalleryViewSettings({
    this.cardSize = GalleryCardSize.medium,
    this.showPageCover = true,
    this.showDocumentPreview = false,
    this.showImagePreview = false,
    this.visiblePropertyIds,
    this.openMode = DatabasePageOpenMode.center,
    this.hideUngrouped = false,
  });

  factory GalleryViewSettings.fromExtra(String rawExtra) {
    try {
      final decoded = rawExtra.isEmpty ? const {} : jsonDecode(rawExtra);
      if (decoded is! Map) return const GalleryViewSettings();
      final settings = decoded[appFlowyGalleryViewSettingsKey];
      if (settings is! Map) return const GalleryViewSettings();
      final sizeName = settings['card_size'];
      final rawOpenMode = settings['open_mode'];
      final size = GalleryCardSize.values.firstWhere(
        (candidate) => candidate.name == sizeName,
        orElse: () => GalleryCardSize.medium,
      );
      final openMode = rawOpenMode is String
          ? DatabasePageOpenMode.values.firstWhere(
              (candidate) => candidate.name == rawOpenMode,
              orElse: () => DatabasePageOpenMode.center,
            )
          : settings['side_peek'] == true
              ? DatabasePageOpenMode.side
              : DatabasePageOpenMode.center;
      final rawVisiblePropertyIds = settings['visible_property_ids'];
      return GalleryViewSettings(
        cardSize: size,
        showPageCover: settings['show_page_cover'] is bool
            ? settings['show_page_cover'] as bool
            : true,
        showDocumentPreview: settings['show_document_preview'] == true,
        showImagePreview: settings['show_image_preview'] == true,
        visiblePropertyIds: rawVisiblePropertyIds is List
            ? rawVisiblePropertyIds.whereType<String>().toSet()
            : null,
        openMode: openMode,
        hideUngrouped: settings['hide_ungrouped'] == true,
      );
    } on FormatException {
      return const GalleryViewSettings();
    }
  }

  final GalleryCardSize cardSize;
  final bool showPageCover;
  final bool showDocumentPreview;
  final bool showImagePreview;
  final Set<String>? visiblePropertyIds;
  final DatabasePageOpenMode openMode;
  final bool hideUngrouped;

  GalleryPreviewMode get previewMode {
    if (showDocumentPreview) {
      return showImagePreview
          ? GalleryPreviewMode.image
          : GalleryPreviewMode.content;
    }
    return showPageCover ? GalleryPreviewMode.cover : GalleryPreviewMode.none;
  }

  GalleryViewSettings withPreviewMode(GalleryPreviewMode mode) => copyWith(
        showPageCover: mode == GalleryPreviewMode.cover,
        showDocumentPreview: mode == GalleryPreviewMode.content ||
            mode == GalleryPreviewMode.image,
        showImagePreview: mode == GalleryPreviewMode.image,
      );

  double get maxCardWidth => switch (cardSize) {
        GalleryCardSize.small => 280,
        GalleryCardSize.medium => 340,
        GalleryCardSize.large => 440,
      };

  double get cardHeight => switch (cardSize) {
        GalleryCardSize.small => 280,
        GalleryCardSize.medium => 340,
        GalleryCardSize.large => 420,
      };

  GalleryViewSettings copyWith({
    GalleryCardSize? cardSize,
    bool? showPageCover,
    bool? showDocumentPreview,
    bool? showImagePreview,
    Set<String>? visiblePropertyIds,
    bool resetVisiblePropertyIds = false,
    DatabasePageOpenMode? openMode,
    bool? hideUngrouped,
  }) =>
      GalleryViewSettings(
        cardSize: cardSize ?? this.cardSize,
        showPageCover: showPageCover ?? this.showPageCover,
        showDocumentPreview: showDocumentPreview ?? this.showDocumentPreview,
        showImagePreview: showImagePreview ?? this.showImagePreview,
        visiblePropertyIds: resetVisiblePropertyIds
            ? null
            : visiblePropertyIds ?? this.visiblePropertyIds,
        openMode: openMode ?? this.openMode,
        hideUngrouped: hideUngrouped ?? this.hideUngrouped,
      );

  Map<String, Object?> toJson() {
    final json = <String, Object?>{
      'card_size': cardSize.name,
      'show_page_cover': showPageCover,
      'show_document_preview': showDocumentPreview,
      'show_image_preview': showDocumentPreview && showImagePreview,
      'open_mode': openMode.name,
      'hide_ungrouped': hideUngrouped,
    };
    if (visiblePropertyIds != null) {
      json['visible_property_ids'] = visiblePropertyIds!.toList();
    }
    return json;
  }
}

String galleryDatabaseViewExtra() => jsonEncode({
      appFlowyDatabaseViewKindKey: appFlowyGalleryViewKind,
      appFlowyGalleryViewSettingsKey: const GalleryViewSettings().toJson(),
    });

/// Feed uses Grid's native row, visibility, filter and sort settings.
enum FeedOpenMode { center, side, fullPage }

enum FeedCardWidth { reading, wide }

enum FeedPropertyLayout { compact, stacked }

class FeedViewSettings {
  const FeedViewSettings({
    this.showCover = true,
    this.showContent = true,
    this.showMedia = true,
    this.openMode = FeedOpenMode.center,
    this.cardWidth = FeedCardWidth.reading,
    this.propertyLayout = FeedPropertyLayout.compact,
    this.visiblePropertyIds,
  });

  factory FeedViewSettings.fromExtra(String raw) {
    try {
      final extra = raw.isEmpty ? const {} : jsonDecode(raw);
      if (extra is! Map) return const FeedViewSettings();
      final settings = extra[appFlowyFeedViewSettingsKey];
      if (settings is! Map) return const FeedViewSettings();
      return FeedViewSettings(
        showCover: settings['show_cover'] != false,
        showContent: settings['show_content'] != false,
        showMedia: settings['show_media'] != false,
        openMode: FeedOpenMode.values.firstWhere(
          (mode) => mode.name == settings['open_mode'],
          orElse: () => FeedOpenMode.center,
        ),
        cardWidth: FeedCardWidth.values.firstWhere(
          (width) => width.name == settings['card_width'],
          orElse: () => FeedCardWidth.reading,
        ),
        propertyLayout: FeedPropertyLayout.values.firstWhere(
          (layout) => layout.name == settings['property_layout'],
          orElse: () => FeedPropertyLayout.compact,
        ),
        visiblePropertyIds: settings['visible_property_ids'] is List
            ? (settings['visible_property_ids'] as List)
                .whereType<String>()
                .toSet()
            : null,
      );
    } on FormatException {
      return const FeedViewSettings();
    }
  }

  final bool showCover;
  final bool showContent;
  final bool showMedia;
  final FeedOpenMode openMode;
  final FeedCardWidth cardWidth;
  final FeedPropertyLayout propertyLayout;

  /// Null means follow the database's default property visibility.
  final Set<String>? visiblePropertyIds;

  Map<String, Object?> toJson() {
    final json = <String, Object?>{
      'show_cover': showCover,
      'show_content': showContent,
      'show_media': showMedia,
      'open_mode': openMode.name,
      'card_width': cardWidth.name,
      'property_layout': propertyLayout.name,
    };
    if (visiblePropertyIds != null) {
      json['visible_property_ids'] = visiblePropertyIds!.toList();
    }
    return json;
  }
}

String feedDatabaseViewExtra() => jsonEncode({
      appFlowyDatabaseViewKindKey: appFlowyFeedViewKind,
      appFlowyFeedViewSettingsKey: const FeedViewSettings().toJson(),
    });

bool isFeedDatabaseView(ViewPB view) =>
    view.layout == ViewLayoutPB.Grid &&
    _hasDatabaseViewKind(view, appFlowyFeedViewKind);

enum ListRowDensity { compact, comfortable }

enum ListCardPreviewMode { none, cover, content, image }

class ListViewSettings {
  const ListViewSettings({
    this.rowDensity = ListRowDensity.compact,
    this.colorFieldId,
    this.colorUnchecked = false,
    this.cardPreview = ListCardPreviewMode.content,
  });

  factory ListViewSettings.fromExtra(String rawExtra) {
    try {
      final decoded = rawExtra.isEmpty ? const {} : jsonDecode(rawExtra);
      if (decoded is! Map) return const ListViewSettings();
      final settings = decoded[appFlowyListViewSettingsKey];
      if (settings is! Map) return const ListViewSettings();
      final rawColorFieldId = settings['color_field_id'];
      final rawCardPreview = settings['card_preview'];
      return ListViewSettings(
        rowDensity: ListRowDensity.values.firstWhere(
          (density) => density.name == settings['row_density'],
          orElse: () => ListRowDensity.compact,
        ),
        colorFieldId: rawColorFieldId is String && rawColorFieldId.isNotEmpty
            ? rawColorFieldId
            : null,
        colorUnchecked: listColorMatchesUnchecked(
          colorFieldId: rawColorFieldId,
          uncheckedForFieldId: settings['color_unchecked_for_field_id'],
        ),
        cardPreview: ListCardPreviewMode.values.firstWhere(
          (mode) => mode.name == rawCardPreview,
          orElse: () => ListCardPreviewMode.content,
        ),
      );
    } on FormatException {
      return const ListViewSettings();
    }
  }

  final ListRowDensity rowDensity;
  final String? colorFieldId;
  final bool colorUnchecked;
  final ListCardPreviewMode cardPreview;

  ListViewSettings copyWith({
    ListRowDensity? rowDensity,
    String? colorFieldId,
    bool clearColorFieldId = false,
    ListCardPreviewMode? cardPreview,
  }) =>
      ListViewSettings(
        rowDensity: rowDensity ?? this.rowDensity,
        colorFieldId:
            clearColorFieldId ? null : colorFieldId ?? this.colorFieldId,
        colorUnchecked: !clearColorFieldId &&
            (colorFieldId == null || colorFieldId == this.colorFieldId) &&
            colorUnchecked,
        cardPreview: cardPreview ?? this.cardPreview,
      );

  Map<String, Object?> toJson() => {
        'row_density': rowDensity.name,
        if (colorFieldId != null) 'color_field_id': colorFieldId,
        if (colorFieldId != null && colorUnchecked)
          'color_unchecked_for_field_id': colorFieldId,
        'card_preview': cardPreview.name,
      };
}

String listDatabaseViewExtra() => jsonEncode({
      appFlowyDatabaseViewKindKey: appFlowyListViewKind,
      appFlowyListViewSettingsKey: const ListViewSettings().toJson(),
    });

enum TimelineScale { hours, day, week, biWeek, month, quarter, year, fiveYears }

class TimelineViewSettings {
  const TimelineViewSettings({
    this.dateFieldId,
    this.endDateFieldId,
    this.scale = TimelineScale.month,
    this.showTable = true,
    this.showSourceTitle = false,
    this.showPageIcon = true,
    this.groupFieldId,
    this.colorFieldId,
    this.visiblePropertyIds,
  });

  factory TimelineViewSettings.fromExtra(String rawExtra) {
    try {
      final decoded = rawExtra.isEmpty ? const {} : jsonDecode(rawExtra);
      if (decoded is! Map) return const TimelineViewSettings();
      final settings = decoded[appFlowyTimelineViewSettingsKey];
      if (settings is! Map) return const TimelineViewSettings();
      final dateFieldId = settings['date_field_id'];
      final endDateFieldId = settings['end_date_field_id'];
      final rawVisiblePropertyIds = settings['visible_property_ids'];
      final scale = TimelineScale.values.firstWhere(
        (candidate) => candidate.name == settings['scale'],
        orElse: () => TimelineScale.month,
      );
      return TimelineViewSettings(
        dateFieldId: dateFieldId is String ? dateFieldId : null,
        endDateFieldId: endDateFieldId is String ? endDateFieldId : null,
        scale: scale,
        showTable: settings['show_table'] is bool
            ? settings['show_table'] as bool
            : true,
        showSourceTitle: settings['show_source_title'] == true,
        showPageIcon: settings['show_page_icon'] != false,
        groupFieldId: settings['group_field_id'] is String
            ? settings['group_field_id'] as String
            : null,
        colorFieldId: settings['color_field_id'] is String
            ? settings['color_field_id'] as String
            : null,
        visiblePropertyIds: rawVisiblePropertyIds is List
            ? rawVisiblePropertyIds.whereType<String>().toSet()
            : null,
      );
    } on FormatException {
      return const TimelineViewSettings();
    }
  }

  final String? dateFieldId;
  final String? endDateFieldId;
  final TimelineScale scale;
  final bool showTable;
  final bool showSourceTitle;
  final bool showPageIcon;
  final String? groupFieldId, colorFieldId;
  final Set<String>? visiblePropertyIds;

  TimelineViewSettings copyWith({
    String? dateFieldId,
    String? endDateFieldId,
    bool clearEndDateFieldId = false,
    TimelineScale? scale,
    bool? showTable,
    bool? showSourceTitle,
    bool? showPageIcon,
    String? groupFieldId,
    String? colorFieldId,
    bool clearGroupFieldId = false,
    bool clearColorFieldId = false,
    Set<String>? visiblePropertyIds,
    bool resetVisiblePropertyIds = false,
  }) =>
      TimelineViewSettings(
        dateFieldId: dateFieldId ?? this.dateFieldId,
        endDateFieldId:
            clearEndDateFieldId ? null : endDateFieldId ?? this.endDateFieldId,
        scale: scale ?? this.scale,
        showTable: showTable ?? this.showTable,
        showSourceTitle: showSourceTitle ?? this.showSourceTitle,
        showPageIcon: showPageIcon ?? this.showPageIcon,
        groupFieldId:
            clearGroupFieldId ? null : groupFieldId ?? this.groupFieldId,
        colorFieldId:
            clearColorFieldId ? null : colorFieldId ?? this.colorFieldId,
        visiblePropertyIds: resetVisiblePropertyIds
            ? null
            : visiblePropertyIds ?? this.visiblePropertyIds,
      );

  Map<String, Object?> toJson() => {
        if (dateFieldId != null) 'date_field_id': dateFieldId,
        if (endDateFieldId != null) 'end_date_field_id': endDateFieldId,
        'scale': scale.name,
        'show_table': showTable,
        'show_source_title': showSourceTitle,
        'show_page_icon': showPageIcon,
        if (groupFieldId != null) 'group_field_id': groupFieldId,
        if (colorFieldId != null) 'color_field_id': colorFieldId,
        if (visiblePropertyIds != null)
          'visible_property_ids': visiblePropertyIds!.toList()..sort(),
      };
}

/// Settings for the Map view. Place values remain in existing URL cells so
/// this additive view metadata does not change Collab's field or cell schema.
class MapViewSettings {
  const MapViewSettings({this.placeFieldId});

  factory MapViewSettings.fromExtra(String rawExtra) {
    try {
      final decoded = rawExtra.isEmpty ? const {} : jsonDecode(rawExtra);
      if (decoded is! Map) return const MapViewSettings();
      final settings = decoded[appFlowyMapViewSettingsKey];
      if (settings is! Map) return const MapViewSettings();
      // Read the previous local key for existing WIP views. New writes use the
      // product-facing Place name.
      final fieldId =
          settings['place_field_id'] ?? settings['location_url_field_id'];
      return MapViewSettings(
        placeFieldId: fieldId is String && fieldId.isNotEmpty ? fieldId : null,
      );
    } on FormatException {
      return const MapViewSettings();
    }
  }

  final String? placeFieldId;

  MapViewSettings copyWith({String? placeFieldId}) => MapViewSettings(
        placeFieldId: placeFieldId ?? this.placeFieldId,
      );

  Map<String, Object?> toJson() => {
        if (placeFieldId != null) 'place_field_id': placeFieldId,
      };
}

String mapDatabaseViewExtra() => jsonEncode({
      appFlowyDatabaseViewKindKey: appFlowyMapViewKind,
      appFlowyMapViewSettingsKey: const MapViewSettings().toJson(),
    });

String timelineDatabaseViewExtra() => jsonEncode({
      appFlowyDatabaseViewKindKey: appFlowyTimelineViewKind,
      appFlowyTimelineViewSettingsKey: const TimelineViewSettings().toJson(),
    });

bool isGalleryDatabaseView(ViewPB view) {
  return _hasDatabaseViewKind(view, appFlowyGalleryViewKind);
}

bool isListDatabaseView(ViewPB view) {
  return _hasDatabaseViewKind(view, appFlowyListViewKind);
}

bool isNativeGridDatabaseView(ViewPB view) =>
    view.layout == ViewLayoutPB.Grid &&
    !isGalleryDatabaseView(view) &&
    !isListDatabaseView(view) &&
    !isTimelineDatabaseView(view) &&
    !isChartDatabaseView(view) &&
    !isDashboardDatabaseView(view) &&
    !isFeedDatabaseView(view);

bool isTimelineDatabaseView(ViewPB view) {
  return _hasDatabaseViewKind(view, appFlowyTimelineViewKind);
}

bool isChartDatabaseView(ViewPB view) {
  return _hasDatabaseViewKind(view, appFlowyChartViewKind);
}

bool isMapDatabaseView(ViewPB view) =>
    view.layout == ViewLayoutPB.Grid &&
    _hasDatabaseViewKind(view, appFlowyMapViewKind);

bool _hasDatabaseViewKind(ViewPB view, String kind) {
  if (view.extra.isEmpty) return false;

  try {
    final extra = jsonDecode(view.extra);
    return extra is Map && extra[appFlowyDatabaseViewKindKey] == kind;
  } on FormatException {
    return false;
  }
}
