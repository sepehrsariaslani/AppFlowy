import 'package:appflowy/workspace/application/favorite/favorite_order.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('saved order only reorders current favorites and retains new pages', () {
    expect(FavoriteOrder.sort(['a', 'b', 'c'], ['foreign', 'b', 'a'], (id) => id),
        ['b', 'a', 'c'],);
  });
  test('reorder follows Flutter insertion index and rejects invalid positions', () {
    expect(FavoriteOrder.reorder(['a', 'b', 'c'], 0, 3), ['b', 'c', 'a']);
    expect(FavoriteOrder.reorder(['a', 'b'], 0, 1), isNull);
    expect(FavoriteOrder.reorder(['a', 'b'], 2, 0), isNull);
  });
  test('filtered drag moves visible pages and retains archived pins', () {
    final all = ['hidden1', 'a', 'hidden2', 'b', 'c', 'hidden3'];
    final visible = ['a', 'b', 'c'];
    final down = FavoriteOrder.filteredMove(all, visible, 0, 3, (id) => id)!;
    final result = FavoriteOrder.reorder(all, down.$1, down.$2)!;
    expect(result.where(visible.contains), ['b', 'c', 'a']);
    expect(result.where((id) => id.startsWith('hidden')),
        ['hidden1', 'hidden2', 'hidden3'],);
    final up = FavoriteOrder.filteredMove(all, visible, 2, 0, (id) => id)!;
    expect(FavoriteOrder.reorder(all, up.$1, up.$2)!.where(visible.contains),
        ['c', 'a', 'b'],);
  });
  test('filtered drag rejects stale or duplicate snapshots', () {
    expect(FavoriteOrder.filteredMove(['a', 'b'], ['b', 'a'], 0, 2, (id) => id),
        isNull,);
    expect(FavoriteOrder.filteredMove(['a', 'a'], ['a'], 0, 1, (id) => id),
        isNull,);
    expect(FavoriteOrder.filteredMove(['a', 'b'], ['a', 'c'], 0, 2, (id) => id),
        isNull,);
  });
  test('invalid stored order falls back safely', () {
    expect(FavoriteOrder.decode('invalid'), isEmpty);
    expect(FavoriteOrder.decode('["a","a",2,"b"]'), ['a', 'b']);
  });
}
