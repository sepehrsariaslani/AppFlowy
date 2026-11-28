import 'package:appflowy/core/config/kv.dart';
import 'package:appflowy/workspace/application/view/page_tree_expansion.dart';
import 'package:flutter_test/flutter_test.dart';

class _Storage implements KeyValueStorage {
  String? value;
  bool failNext = false;
  @override
  Future<String?> get(String key) async => value;
  @override
  Future<void> set(String key, String data) async {
    await Future<void>.delayed(Duration.zero);
    if (failNext) {
      failNext = false;
      throw StateError('write failed');
    }
    value = data;
  }
  @override
  Future<T?> getWithFormat<T>(String key, T Function(String) formatter) async =>
      value == null ? null : formatter(value!);
  @override
  Future<void> remove(String key) async { value = null; }
  @override
  Future<void> clear() async { value = null; }
}

void main() {
  test('simultaneous branches preserve independent expansion preferences', () async {
    final store = PageTreeExpansionStore();
    final storage = _Storage();
    await Future.wait([
      store.update(storage, {'a': true}),
      store.update(storage, {'b': true}),
      store.update(storage, {'c': true}),
    ]);
    expect(PageTreeExpansionStore.decode(storage.value), {'a': true, 'b': true, 'c': true});
    await store.update(storage, {'a': false, 'b': false});
    expect(await store.isExpanded(storage, 'c'), isTrue);
    expect(await store.isExpanded(storage, 'a'), isFalse);
  });

  test('rapid expand then collapse persists last intent', () async {
    final store = PageTreeExpansionStore();
    final storage = _Storage();
    await Future.wait([
      store.update(storage, {'a': true}),
      store.update(storage, {'a': false}),
    ]);
    expect(await store.isExpanded(storage, 'a'), isFalse);
  });

  test('invalid preference and failed write do not block later updates', () async {
    final store = PageTreeExpansionStore();
    final storage = _Storage()..value = 'bad json'..failNext = true;
    await expectLater(store.update(storage, {'a': true}), throwsStateError);
    await store.update(storage, {'b': true});
    expect(await store.isExpanded(storage, 'b'), isTrue);
    expect(PageTreeExpansionStore.decode('{"a":false,"b":true,"c":1}'), {'b': true});
  });
}
