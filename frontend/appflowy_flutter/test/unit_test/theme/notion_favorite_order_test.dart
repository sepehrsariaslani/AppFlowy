import 'package:appflowy/workspace/application/favorite/favorite_order.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('saved order only reorders current favorites and retains new pages', () {
    expect(FavoriteOrder.sort(['a', 'b', 'c'], ['foreign', 'b', 'a'], (id) => id),
        ['b', 'a', 'c']);
  });
  test('reorder follows Flutter insertion index and rejects invalid positions', () {
    expect(FavoriteOrder.reorder(['a', 'b', 'c'], 0, 3), ['b', 'c', 'a']);
    expect(FavoriteOrder.reorder(['a', 'b'], 0, 1), isNull);
    expect(FavoriteOrder.reorder(['a', 'b'], 2, 0), isNull);
  });
  test('invalid stored order falls back safely', () {
    expect(FavoriteOrder.decode('invalid'), isEmpty);
    expect(FavoriteOrder.decode('["a","a",2,"b"]'), ['a', 'b']);
  });
}
