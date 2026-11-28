import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';

enum SearchMatchFilter { all, title }
enum SearchEditedFilter { any, today, week, month }
enum SearchAuthorFilter { any, createdByMe, editedByMe }

/// Refine results from the current authorized workspace cache only.
class SearchMetadataFilter {
  const SearchMetadataFilter({
    this.match = SearchMatchFilter.all,
    this.edited = SearchEditedFilter.any,
    this.author = SearchAuthorFilter.any,
    this.spaceId,
  });
  final SearchMatchFilter match;
  final SearchEditedFilter edited;
  final SearchAuthorFilter author;
  final String? spaceId;

  bool get active => match != SearchMatchFilter.all ||
      edited != SearchEditedFilter.any || author != SearchAuthorFilter.any ||
      spaceId != null;

  SearchMetadataFilter withMatch(SearchMatchFilter value) =>
      SearchMetadataFilter(match: value, edited: edited, author: author, spaceId: spaceId);
  SearchMetadataFilter withEdited(SearchEditedFilter value) =>
      SearchMetadataFilter(match: match, edited: value, author: author, spaceId: spaceId);
  SearchMetadataFilter withAuthor(SearchAuthorFilter value) =>
      SearchMetadataFilter(match: match, edited: edited, author: value, spaceId: spaceId);
  SearchMetadataFilter withSpace(String? value) =>
      SearchMetadataFilter(match: match, edited: edited, author: author, spaceId: value);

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
      if (accountId == null || accountId.isEmpty) return false;
      if (author == SearchAuthorFilter.createdByMe &&
          (!view.hasCreatedBy() || view.createdBy.toString() != accountId)) return false;
      if (author == SearchAuthorFilter.editedByMe &&
          (!view.hasLastEditedBy() || view.lastEditedBy.toString() != accountId)) return false;
    }
    if (edited != SearchEditedFilter.any) {
      final seconds = view.lastEdited.toInt();
      if (seconds <= 0 || seconds > 253402300799) return false;
      final date = DateTime.fromMillisecondsSinceEpoch(seconds * 1000).toLocal();
      final local = now.toLocal();
      final start = switch (edited) {
        SearchEditedFilter.today => DateTime(local.year, local.month, local.day),
        SearchEditedFilter.week => local.subtract(const Duration(days: 7)),
        SearchEditedFilter.month => local.subtract(const Duration(days: 30)),
        SearchEditedFilter.any => local,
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
