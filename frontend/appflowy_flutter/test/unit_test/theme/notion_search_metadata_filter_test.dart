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
    lastEdited: Int64(now.subtract(const Duration(days: 2)).millisecondsSinceEpoch ~/ 1000));
  final views = {for (final view in [space, parent, page]) view.id: view};
  bool matches(SearchMetadataFilter filter, {ViewPB? view, String? account = '7'}) =>
      filter.matches(title: page.name, query: 'کتاب', view: view ?? page,
        views: views, accountId: account, now: now);

  test('combined title, space, author and edited date filters', () {
    const filter = SearchMetadataFilter(match: SearchMatchFilter.title,
      spaceId: 'space', author: SearchAuthorFilter.createdByMe, edited: SearchEditedFilter.week);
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

  test('missing metadata is excluded when author or date is selected', () {
    final missing = ViewPB(id: 'missing');
    expect(matches(const SearchMetadataFilter(author: SearchAuthorFilter.createdByMe), view: missing), isFalse);
    expect(matches(const SearchMetadataFilter(edited: SearchEditedFilter.month), view: missing), isFalse);
  });
}
