import 'package:appflowy/core/config/kv.dart';
import 'package:appflowy/workspace/application/view/page_tree_expansion.dart';
import 'package:appflowy/workspace/presentation/home/menu/view/page_tree_navigation.dart';
import 'package:flutter/services.dart';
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
  test('vertical navigation clamps boundaries and supports Home/End', () {
    expect(PageTreeNavigation.nextIndex(1, 3, LogicalKeyboardKey.arrowDown), 2);
    expect(PageTreeNavigation.nextIndex(0, 3, LogicalKeyboardKey.arrowUp), 0);
    expect(PageTreeNavigation.nextIndex(2, 3, LogicalKeyboardKey.arrowDown), 2);
    expect(PageTreeNavigation.nextIndex(2, 3, LogicalKeyboardKey.home), 0);
    expect(PageTreeNavigation.nextIndex(0, 3, LogicalKeyboardKey.end), 2);
    expect(PageTreeNavigation.nextIndex(-1, 0, LogicalKeyboardKey.end), -1);
  });

  test('collapse removes unmounted descendants and preserves other branches', () async {
    final store = PageTreeExpansionStore();
    final storage = _Storage();
    await store.update(storage, {'root': true, 'deep': true, 'other': true});
    await store.collapseDescendants(storage,
      knownIds: {'root'},
      belongsToBranch: (id) async => id == 'deep',
      stillCurrent: () => true,
    );
    expect(PageTreeExpansionStore.decode(storage.value), {'other': true});
  });

  test('later expansion wins during asynchronous ancestry lookup', () async {
    final store = PageTreeExpansionStore();
    final storage = _Storage();
    await store.update(storage, {'root': true, 'deep': true});
    await store.collapseDescendants(storage,
      knownIds: {'root'},
      belongsToBranch: (id) async {
        await store.update(storage, {id: true});
        return true;
      },
      stillCurrent: () => true,
    );
    expect(await store.isExpanded(storage, 'deep'), isTrue);
    expect(await store.isExpanded(storage, 'root'), isFalse);
  });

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

  test('reveal ancestors preserves newer manual collapse and other branches', () async {
    final store = PageTreeExpansionStore();
    final storage = _Storage();
    await store.update(storage, {'root': true, 'other': true});
    final cutoff = store.revision;
    await store.update(storage, {'root': false});
    final applied = await store.revealAncestors(storage,
      ids: ['root', 'child'], cutoff: cutoff, stillCurrent: () => true,
    );
    expect(applied, {'child'});
    expect(PageTreeExpansionStore.decode(storage.value), {'other': true, 'child': true});
  });

  test('obsolete reveal does not change stored expansion', () async {
    final store = PageTreeExpansionStore();
    final storage = _Storage();
    await store.update(storage, {'other': true});
    expect(await store.revealAncestors(storage,
      ids: ['root'], cutoff: store.revision, stillCurrent: () => false,
    ), isEmpty,
    );
    expect(PageTreeExpansionStore.decode(storage.value), {'other': true});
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
