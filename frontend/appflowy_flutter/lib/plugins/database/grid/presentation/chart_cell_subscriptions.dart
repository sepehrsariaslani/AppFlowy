class ChartCellSubscription {
  const ChartCellSubscription({required this.rowId, required this.fieldId});

  final String rowId;
  final String fieldId;

  String get key => '$rowId:$fieldId';
}

List<ChartCellSubscription> chartCellSubscriptions({
  required bool usesSharedGridBloc,
  required Iterable<String> rowIds,
  required Iterable<String> fieldIds,
}) {
  if (usesSharedGridBloc) return const [];
  return [
    for (final rowId in rowIds)
      for (final fieldId in fieldIds)
        ChartCellSubscription(rowId: rowId, fieldId: fieldId),
  ];
}
