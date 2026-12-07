import 'package:appflowy/plugins/database/widgets/card/feed_page_reference.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('accepts only supported explicit view references', () {
    for (final type in ['sub_page', 'grid', 'board', 'calendar']) {
      expect(feedReferencedViewId(type, {'view_id': 'view-123_abc'}), 'view-123_abc');
    }
    expect(feedReferencedViewId('paragraph', {'view_id': 'view-123'}), isNull);
    expect(feedReferencedViewId('grid', {'parent_id': 'view-123'}), isNull);
  });

  test('rejects malformed or URL-like references', () {
    for (final value in [null, 42, '', ' abc', 'abc ', 'https://example.com',
      '../view', 'a/b', 'a\n', List.filled(129, 'a').join(),]) {
      expect(feedReferencedViewId('sub_page', {'view_id': value}), isNull);
    }
  });
}
