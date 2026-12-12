import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';

enum SearchMatchFilter { all, title }
enum SearchEditedFilter { any, today, week, month, custom }
enum SearchAuthorFilter { any, createdByMe, editedByMe, createdBy, editedBy }

/// Calendar dates, inclusive on both ends; use local midnight boundaries
/// rather than 24-hour durations (including daylight-saving transitions).
class SearchDateRange {
  SearchDateRange(DateTime start, DateTime end)
      : start = DateTime(start.year, start.month, start.day),
        end = DateTime(end.year, end.month, end.day);
  final DateTime start;
  final DateTime end;
  bool get valid => !end.isBefore(start);
  bool contains(DateTime date) => valid && !date.toLocal().isBefore(start) &&
      date.toLocal().isBefore(DateTime(end.year, end.month, end.day + 1));
}

/// Refine results from the current authorized workspace cache only.
class SearchMetadataFilter {
  const SearchMetadataFilter({
    this.match = SearchMatchFilter.all,
    this.edited = SearchEditedFilter.any,
    this.author = SearchAuthorFilter.any,
    this.spaceId,
    this.dateRange,
    this.authorId,
    this.authorName,
  });
  final SearchMatchFilter match;
  final SearchEditedFilter edited;
  final SearchAuthorFilter author;
  final String? spaceId;
  final SearchDateRange? dateRange;
  final String? authorId;
  final String? authorName;

  bool get active => match != SearchMatchFilter.all ||
      edited != SearchEditedFilter.any || author != SearchAuthorFilter.any ||
      spaceId != null;

  SearchMetadataFilter withMatch(SearchMatchFilter value) =>
      SearchMetadataFilter(match: value, edited: edited, author: author, spaceId: spaceId,
        dateRange: dateRange, authorId: authorId, authorName: authorName,);
  SearchMetadataFilter withEdited(SearchEditedFilter value) =>
      SearchMetadataFilter(match: match, edited: value, author: author, spaceId: spaceId,
        authorId: authorId, authorName: authorName, dateRange: value == SearchEditedFilter.custom ? dateRange : null,);
  SearchMetadataFilter withDateRange(SearchDateRange value) =>
      SearchMetadataFilter(match: match, edited: SearchEditedFilter.custom, author: author,
        spaceId: spaceId, dateRange: value, authorId: authorId, authorName: authorName,);
  SearchMetadataFilter withAuthor(SearchAuthorFilter value, {String? id, String? name}) =>
      SearchMetadataFilter(match: match, edited: edited, author: value, spaceId: spaceId,
        dateRange: dateRange, authorId: id, authorName: name,);
  SearchMetadataFilter withSpace(String? value) =>
      SearchMetadataFilter(match: match, edited: edited, author: author, spaceId: value,
        dateRange: dateRange, authorId: authorId, authorName: authorName,);

  static Set<String> authorIds(Iterable<ViewPB> views, {required bool created}) =>
      {for (final view in views)
        if (created ? view.hasCreatedBy() && view.createdBy.toInt() > 0
            : view.hasLastEditedBy() && view.lastEditedBy.toInt() > 0)
          created ? view.createdBy.toString() : view.lastEditedBy.toString(),};

  bool matches({
    required String title,
    required String query,
    required ViewPB? view,
    required Map<String, ViewPB> views,
    required String? accountId,
    required DateTime now,
  }) {
    if (view == null) return false;
    if (match == SearchMatchFilter.title && !PersianSearch.matches(title, query)) return false;
    if (spaceId != null && !belongsToSpace(view, spaceId!, views)) return false;
    if (author != SearchAuthorFilter.any) {
      final self = author == SearchAuthorFilter.createdByMe || author == SearchAuthorFilter.editedByMe;
      final id = self ? accountId : authorId;
      if (id == null || id.isEmpty) return false;
      final created = author == SearchAuthorFilter.createdByMe || author == SearchAuthorFilter.createdBy;
      if (created ? !view.hasCreatedBy() || view.createdBy.toString() != id
          : !view.hasLastEditedBy() || view.lastEditedBy.toString() != id) {
        return false;
      }
    }
    if (edited != SearchEditedFilter.any) {
      final seconds = view.lastEdited.toInt();
      if (seconds <= 0 || seconds > 253402300799) return false;
      final date = DateTime.fromMillisecondsSinceEpoch(seconds * 1000).toLocal();
      if (edited == SearchEditedFilter.custom) return dateRange?.contains(date) == true;
      final local = now.toLocal();
      final start = switch (edited) {
        SearchEditedFilter.today => DateTime(local.year, local.month, local.day),
        SearchEditedFilter.week => local.subtract(const Duration(days: 7)),
        SearchEditedFilter.month => local.subtract(const Duration(days: 30)),
        SearchEditedFilter.any || SearchEditedFilter.custom => local,
      };
      if (date.isBefore(start) || date.isAfter(local)) return false;
    }
    return true;
  }

  static bool belongsToSpace(ViewPB view, String spaceId, Map<String, ViewPB> views) {
    final space = views[spaceId];
    if (space == null || !space.isSpace) return false;
    final seen = <String>{};
    ViewPB? cursor = view;
    while (cursor != null && seen.add(cursor.id)) {
      if (cursor.id == spaceId) return true;
      cursor = views[cursor.parentViewId];
    }
    return false;
  }
}
