import 'package:appflowy/workspace/application/command_palette/search_metadata_filter.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:fixnum/fixnum.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final now = DateTime(2026, 11, 28, 12);
  final space = ViewPB(id: 'space', parentViewId: 'root', extra: '{"is_space":true}');
  final parent = ViewPB(id: 'parent', parentViewId: 'space');
  final page = ViewPB(id: 'page', parentViewId: 'parent', name: 'كتاب',
    createdBy: Int64(7), lastEditedBy: Int64(8),
    lastEdited: Int64(now.subtract(const Duration(days: 2)).millisecondsSinceEpoch ~/ 1000),);
  final views = {for (final view in [space, parent, page]) view.id: view};
  bool matches(SearchMetadataFilter filter, {ViewPB? view, String? account = '7'}) =>
      filter.matches(title: page.name, query: 'کتاب', view: view ?? page,
        views: views, accountId: account, now: now,);

  test('combined title, space, author and edited date filters', () {
    const filter = SearchMetadataFilter(match: SearchMatchFilter.title,
      spaceId: 'space', author: SearchAuthorFilter.createdByMe, edited: SearchEditedFilter.week,);
    expect(matches(filter), isTrue);
    expect(matches(filter.withEdited(SearchEditedFilter.today)), isFalse);
    expect(matches(filter.withAuthor(SearchAuthorFilter.editedByMe)), isFalse);
    expect(matches(filter.withAuthor(SearchAuthorFilter.editedByMe), account: '8'), isTrue);
  });

  test('space traversal is bounded for invalid parents and cycles', () {
    final cyclic = ViewPB(id: 'cyclic', parentViewId: 'cyclic');
    expect(SearchMetadataFilter.belongsToSpace(page, 'space', views), isTrue);
    expect(SearchMetadataFilter.belongsToSpace(cyclic, 'space', {...views, 'cyclic': cyclic}), isFalse);
    expect(SearchMetadataFilter.belongsToSpace(page, 'missing', views), isFalse);
  });

  test('custom dates include the entire end day and reject inverted ranges', () {
    final range = SearchDateRange(DateTime(2026, 11, 25), DateTime(2026, 11, 26));
    expect(matches(const SearchMetadataFilter().withDateRange(range)), isTrue);
    expect(range.contains(DateTime(2026,11,26,23,59,59)), isTrue);
    expect(range.contains(DateTime(2026,11,27)), isFalse);
    expect(SearchDateRange(DateTime(2026,11,27), DateTime(2026,11,26)).valid, isFalse);
  });

  test('specific creator and editor match independently without account', () {
    final filter = const SearchMetadataFilter().withAuthor(SearchAuthorFilter.createdBy, id: '7');
    expect(matches(filter, account: null), isTrue);
    expect(matches(filter.withAuthor(SearchAuthorFilter.editedBy, id: '7')), isFalse);
    expect(matches(filter.withAuthor(SearchAuthorFilter.editedBy, id: '8')), isTrue);
    expect(SearchMetadataFilter.authorIds(views.values, created: true), {'7'});
    expect(SearchMetadataFilter.authorIds(views.values, created: false), {'8'});
  });

  test('changing filters retains custom range and author selection', () {
    final range = SearchDateRange(DateTime(2026,11,25), DateTime(2026,11,28));
    final filter = const SearchMetadataFilter().withDateRange(range)
        .withAuthor(SearchAuthorFilter.editedBy, id: '8', name: 'Author').withMatch(SearchMatchFilter.title);
    expect(filter.dateRange, same(range));
    expect(filter.authorId, '8');
    expect(filter.authorName, 'Author');
    expect(filter.withSpace('space').authorName, 'Author');
    expect(filter.withAuthor(SearchAuthorFilter.any).authorName, isNull);
    expect(filter.withEdited(SearchEditedFilter.today).dateRange, isNull);
  });

  test('missing metadata is excluded when author or date is selected', () {
    final missing = ViewPB(id: 'missing');
    expect(matches(const SearchMetadataFilter(author: SearchAuthorFilter.createdByMe), view: missing), isFalse);
    expect(matches(const SearchMetadataFilter(edited: SearchEditedFilter.month), view: missing), isFalse);
  });
}
