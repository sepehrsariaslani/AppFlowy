import 'package:easy_localization/easy_localization.dart';

enum RollupAggregation {
  showOriginal,
  showUnique,
  countAll,
  countValues,
  countUnique,
  percentEmpty,
  percentNotEmpty,
  sum,
  average,
  median,
  minimum,
  maximum,
  range,
  earliestDate,
  latestDate,
  dateRange,
  countEmpty,
  countNotEmpty,
}

/// Logical result kinds are independent of the legacy physical backing field.
enum RollupResultKind { number, percentage, date, dateRange, list }

extension RollupAggregationLabel on RollupAggregation {
  RollupResultKind get resultKind => switch (this) {
        RollupAggregation.showOriginal ||
        RollupAggregation.showUnique => RollupResultKind.list,
        RollupAggregation.percentEmpty ||
        RollupAggregation.percentNotEmpty => RollupResultKind.percentage,
        RollupAggregation.earliestDate ||
        RollupAggregation.latestDate => RollupResultKind.date,
        RollupAggregation.dateRange => RollupResultKind.dateRange,
        _ => RollupResultKind.number,
      };

  String get persianLabel => switch (this) {
        RollupAggregation.showOriginal =>
          'databaseRollup.aggregation.showOriginal'.tr(),
        RollupAggregation.showUnique =>
          'databaseRollup.aggregation.showUnique'.tr(),
        RollupAggregation.countAll => 'databaseRollup.aggregation.countAll'.tr(),
        RollupAggregation.countValues =>
          'databaseRollup.aggregation.countValues'.tr(),
        RollupAggregation.countUnique =>
          'databaseRollup.aggregation.countUnique'.tr(),
        RollupAggregation.countEmpty =>
          'databaseRollup.aggregation.countEmpty'.tr(),
        RollupAggregation.countNotEmpty =>
          'databaseRollup.aggregation.countNotEmpty'.tr(),
        RollupAggregation.percentEmpty =>
          'databaseRollup.aggregation.percentEmpty'.tr(),
        RollupAggregation.percentNotEmpty =>
          'databaseRollup.aggregation.percentNotEmpty'.tr(),
        RollupAggregation.sum => 'databaseRollup.aggregation.sum'.tr(),
        RollupAggregation.average => 'databaseRollup.aggregation.average'.tr(),
        RollupAggregation.median => 'databaseRollup.aggregation.median'.tr(),
        RollupAggregation.minimum => 'databaseRollup.aggregation.minimum'.tr(),
        RollupAggregation.maximum => 'databaseRollup.aggregation.maximum'.tr(),
        RollupAggregation.range => 'databaseRollup.aggregation.range'.tr(),
        RollupAggregation.earliestDate =>
          'databaseRollup.aggregation.earliestDate'.tr(),
        RollupAggregation.latestDate =>
          'databaseRollup.aggregation.latestDate'.tr(),
        RollupAggregation.dateRange =>
          'databaseRollup.aggregation.dateRange'.tr(),
      };

  bool get requiresNumbers => switch (this) {
        RollupAggregation.sum ||
        RollupAggregation.average ||
        RollupAggregation.median ||
        RollupAggregation.minimum ||
        RollupAggregation.maximum ||
        RollupAggregation.range =>
          true,
        _ => false,
      };

  bool get requiresDates => switch (this) {
        RollupAggregation.earliestDate ||
        RollupAggregation.latestDate ||
        RollupAggregation.dateRange =>
          true,
        _ => false,
      };
}

class RollupDefinition {
  const RollupDefinition({
    required this.relationFieldId,
    required this.targetFieldId,
    required this.aggregation,
  });

  final String relationFieldId;
  final String targetFieldId;
  final RollupAggregation aggregation;

  Map<String, dynamic> toJson() => {
        'relationFieldId': relationFieldId,
        'targetFieldId': targetFieldId,
        'aggregation': aggregation.name,
      };

  static RollupDefinition? fromJson(Object? value) {
    if (value is! Map) return null;
    try {
      final json = Map<String, dynamic>.from(value);
      return RollupDefinition(
        relationFieldId: json['relationFieldId'] as String,
        targetFieldId: json['targetFieldId'] as String,
        aggregation: RollupAggregation.values.byName(
          json['aggregation'] as String,
        ),
      );
    } catch (_) {
      return null;
    }
  }
}
