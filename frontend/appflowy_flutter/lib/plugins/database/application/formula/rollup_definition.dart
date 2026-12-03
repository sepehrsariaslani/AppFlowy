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
        RollupAggregation.showOriginal => 'نمایش مقدارها',
        RollupAggregation.showUnique => 'نمایش مقدارهای یکتا',
        RollupAggregation.countAll => 'شمارش همهٔ صفحه‌ها',
        RollupAggregation.countValues => 'شمارش مقدارهای ثبت‌شده',
        RollupAggregation.countUnique => 'شمارش مقدارهای یکتا',
        RollupAggregation.percentEmpty => 'درصد مقدارهای خالی',
        RollupAggregation.percentNotEmpty => 'درصد مقدارهای پر',
        RollupAggregation.sum => 'جمع',
        RollupAggregation.average => 'میانگین',
        RollupAggregation.median => 'میانه',
        RollupAggregation.minimum => 'کمترین مقدار',
        RollupAggregation.maximum => 'بیشترین مقدار',
        RollupAggregation.range => 'بازه',
        RollupAggregation.earliestDate => 'قدیمی‌ترین تاریخ',
        RollupAggregation.latestDate => 'جدیدترین تاریخ',
        RollupAggregation.dateRange => 'بازهٔ تاریخ',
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
