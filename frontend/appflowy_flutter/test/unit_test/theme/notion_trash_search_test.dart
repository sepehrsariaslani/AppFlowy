import 'package:appflowy/plugins/trash/application/trash_search.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/trash.pb.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('matches Persian variants and numbers in deleted page titles', () {
    final items = [TrashPB(id: '1', name: 'برنامه‌ريزي ۱۲'), TrashPB(id: '2', name: 'فروش')];
    expect(TrashSearch.filter(items, 'برنامه ریزی 12', 'بدون عنوان').map((e) => e.id), ['1']);
    expect(items.length, 2);
  });
  test('untitled pages match their localized display name', () {
    final items = [TrashPB(id: '1', name: ''), TrashPB(id: '2', name: 'فروش')];
    expect(TrashSearch.filter(items, 'بدون عنوان', 'بدون عنوان').single.id, '1');
  });
  test('empty query retains all entries and unmatched query returns none', () {
    final items = [TrashPB(id: '1', name: 'A')];
    expect(TrashSearch.filter(items, ' ', 'Untitled'), items);
    expect(TrashSearch.filter(items, 'B', 'Untitled'), isEmpty);
  });
}
