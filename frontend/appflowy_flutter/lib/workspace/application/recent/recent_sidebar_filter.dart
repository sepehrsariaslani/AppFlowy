import 'package:appflowy/workspace/application/command_palette/persian_search.dart';

/// Filters a recent-page snapshot without changing its chronological order
/// or mutating the underlying history.
class RecentSidebarFilter {
  static bool hasQuery(String query) => PersianSearch.compact(query).isNotEmpty;

  static List<T> matching<T>(
    Iterable<T> items,
    String query,
    String Function(T) title,
  ) {
    if (!hasQuery(query)) return items.toList();
    return items.where((item) => PersianSearch.matches(title(item), query)).toList();
  }
}
