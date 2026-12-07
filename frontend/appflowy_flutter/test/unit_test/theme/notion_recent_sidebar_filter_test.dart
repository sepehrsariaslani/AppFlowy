import 'package:appflowy/workspace/application/recent/recent_sidebar_filter.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('matches Persian letters, digits and half spaces without changing order', () {
    final titles = ['برنامه‌ریزی ۱۲', 'فروش', 'برنامه ريزي 12'];
    expect(RecentSidebarFilter.matching(titles, 'برنامه ریزی ١٢', (s) => s),
        [titles.first, titles.last],);
    expect(titles.length, 3);
  });

  test('empty or invisible query keeps all pages', () {
    final titles = ['a', 'b'];
    expect(RecentSidebarFilter.hasQuery('  \u200c '), isFalse);
    expect(RecentSidebarFilter.matching(titles, ' ', (s) => s), titles);
  });

  test('missing result returns empty and does not modify source', () {
    final titles = ['A', 'B'];
    expect(RecentSidebarFilter.matching(titles, 'C', (s) => s), isEmpty);
    expect(titles, ['A', 'B']);
  });
}
