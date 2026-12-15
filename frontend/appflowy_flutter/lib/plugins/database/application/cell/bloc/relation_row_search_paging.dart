import 'package:appflowy/workspace/application/command_palette/persian_search.dart';

const relationRowSearchPageSize = 50;

List<T> filterRelationRows<T>({
  required Iterable<T> rows,
  required String query,
  required String Function(T row) titleOf,
  String? emptyTitleFallback,
}) {
  final normalizedQuery = PersianSearch.normalize(query);
  if (normalizedQuery.isEmpty) {
    return rows.toList(growable: false);
  }

  return rows.where((row) {
    final title = titleOf(row);
    final searchableTitle = title.trim().isEmpty && emptyTitleFallback != null
        ? emptyTitleFallback
        : title;
    return PersianSearch.normalize(searchableTitle).contains(normalizedQuery);
  }).toList(growable: false);
}

List<T> visibleRelationRows<T>(Iterable<T> rows, int limit) {
  return rows.take(limit < 0 ? 0 : limit).toList(growable: false);
}

int nextRelationRowsVisibleCount({
  required int currentCount,
  required int totalCount,
}) {
  if (currentCount >= totalCount) return totalCount;
  return (currentCount + relationRowSearchPageSize)
      .clamp(0, totalCount)
      .toInt();
}
