import 'package:appflowy/core/config/kv.dart';
import 'package:appflowy/mobile/presentation/home/tab/mobile_tab_preferences.dart';
import 'package:flutter_test/flutter_test.dart';

class _Storage implements KeyValueStorage {
  final values = <String, String>{};
  @override
  Future<String?> get(String key) async => values[key];
  @override
  Future<void> set(String key, String value) async { values[key] = value; }
  @override
  Future<T?> getWithFormat<T>(String key, T Function(String) formatter) async =>
      values[key] == null ? null : formatter(values[key]!);
  @override
  Future<void> remove(String key) async { values.remove(key); }
  @override
  Future<void> clear() async { values.clear(); }
}

void main() {
  test('recovers complete order from malformed, duplicate and outdated ids', () {
    final saved = MobileTabPreferences.decode('{"version":1,"order":[2,2,-1,99,"1"],"selected":99}', 4);
    expect(saved.order, [2,0,1,3]);
    expect(saved.selected, 0);
    expect(MobileTabPreferences.decode('invalid', 4).order, [0,1,2,3]);
  });

  test('reorder preserves selected tab identity and rejects invalid indexes', () {
    final original = MobileTabPreferences(order: [0,1,2,3], selected: 2, count: 4);
    final moved = original.reorder(2, 0);
    expect(moved.order, [2,0,1,3]);
    expect(moved.selected, 2);
    expect(moved.select(2).selected, 1);
    expect(moved.reorder(-1, 0), same(moved));
    expect(moved.select(99), same(moved));
  });

  test('workspace and account keys are independent; reads await pending writes', () async {
    final storage = _Storage();
    MobileTabPreferenceStore store(String account, String workspace) =>
        MobileTabPreferenceStore(storage, MobileTabPreferenceStore.scopedKey(account, workspace));
    final first = store('u1','w1');
    final selected = MobileTabPreferences(order: [2,0,1,3], selected: 2, count: 4);
    final pending = first.write(selected);
    expect((await store('u1','w1').read(4)).selected, 2);
    await pending;
    expect((await store('u1','w2').read(4)).selected, 0);
    expect((await store('u2','w1').read(4)).selected, 0);
    expect(MobileTabPreferenceStore.scopedKey('a.b','c'), isNot(MobileTabPreferenceStore.scopedKey('a','b.c')));
  });
}
