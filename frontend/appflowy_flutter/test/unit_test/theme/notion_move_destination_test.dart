import 'package:appflowy/workspace/application/view/move_destination_guard.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:flutter_test/flutter_test.dart';

ViewPB page(String id, {String parent = 'root', String extra = ''}) =>
    ViewPB(id: id, parentViewId: parent, layout: ViewLayoutPB.Document, extra: extra);

void main() {
  test('allows an unchanged source and valid document destination', () {
    expect(MoveDestinationGuard.valid(page('a'), page('a'), page('b'), [page('root')]), isTrue);
  });
  test('rejects self, descendants and stale source parent', () {
    expect(MoveDestinationGuard.valid(page('a'), page('a'), page('a'), []), isFalse);
    expect(MoveDestinationGuard.valid(page('a'), page('a'), page('b'), [page('a')]), isFalse);
    expect(MoveDestinationGuard.valid(page('a'), page('a', parent: 'other'), page('b'), []), isFalse);
  });
  test('rejects archived destinations and archived ancestors', () {
    final archived = page('b', extra: '{"notion_archive_v1":true}');
    expect(MoveDestinationGuard.valid(page('a'), page('a'), archived, []), isFalse);
    expect(MoveDestinationGuard.valid(page('a'), page('a'), page('c'), [archived]), isFalse);
  });
}
