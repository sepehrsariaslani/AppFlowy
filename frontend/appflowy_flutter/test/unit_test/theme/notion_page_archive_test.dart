import 'package:appflowy/workspace/application/view/page_archive.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:flutter_test/flutter_test.dart';

ViewPB page(String id, String parent, {String extra = ''}) =>
    ViewPB(id: id, parentViewId: parent, layout: ViewLayoutPB.Document, extra: extra);

void main() {
  test('archive hides descendants but preserves unrelated pages and metadata', () {
    final parent = page('a', 'root', extra: '{"notion_archive_v1":true,"other":42}');
    final child = page('b', 'a');
    final deep = page('c', 'b');
    final other = page('d', 'root');
    expect(PageArchiveIndex.hidden([parent, child, deep, other]), {'a','b','c'});
    final extra = <String,dynamic>{PageArchiveIndex.key: true, 'other':42};
    PageArchiveIndex.write(extra, false);
    expect(extra, {'other':42});
  });

  test('cycles and malformed metadata do not loop or hide unrelated pages', () {
    expect(PageArchiveIndex.hidden([page('a','b'), page('b','a',extra:'bad')]), isEmpty);
  });

  test('restoring parent preserves separately archived descendants', () {
    expect(
      PageArchiveIndex.hidden([
        page('a', 'root'),
        page('b', 'a', extra: '{"notion_archive_v1":true}'),
        page('c', 'b'),
      ]),
      {'b', 'c'},
    );
  });

  test('archive index handles a long tree without recursion', () {
    final views = [page('0', 'root', extra:'{"notion_archive_v1":true}')];
    for (var i = 1; i < 2500; i++) {
      views.add(page('$i', '${i - 1}'));
    }
    expect(PageArchiveIndex.hidden(views.reversed).length, 2500);
  });

  test('archive marker is boolean and leaves unrelated metadata intact', () {
    expect(PageArchiveIndex.archived(page('a','root',extra:'{"notion_archive_v1":"true"}')), isFalse);
    final extra = <String,dynamic>{'cover':'image', 'full_width':true};
    PageArchiveIndex.write(extra, true);
    expect(extra, {'cover':'image','full_width':true,PageArchiveIndex.key:true});
    PageArchiveIndex.write(extra, false);
    expect(extra, {'cover':'image','full_width':true});
  });

  test('root, database, and locked pages cannot be archived', () {
    expect(PageArchiveIndex.canArchive(page('root','root')), isFalse);
    final locked = page('a','root')..isLocked = true;
    expect(PageArchiveIndex.canArchive(locked), isFalse);
    final database = page('db','root')..layout = ViewLayoutPB.Grid;
    expect(PageArchiveIndex.canArchive(database), isFalse);
  });
}
