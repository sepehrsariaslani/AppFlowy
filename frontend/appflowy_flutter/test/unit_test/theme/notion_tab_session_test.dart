import 'package:appflowy/core/config/kv.dart';
import 'package:appflowy/workspace/application/tabs/tab_session.dart';
import 'package:appflowy/workspace/application/tabs/navigation_history.dart';
import 'package:appflowy/workspace/application/tabs/closed_tab_history.dart';
import 'package:flutter_test/flutter_test.dart';

class _Storage implements KeyValueStorage {
  final values = <String, String>{};
  bool failNext = false;
  @override
  Future<String?> get(String key) async => values[key];
  @override
  Future<void> set(String key, String value) async {
    if (failNext) {
      failNext = false;
      throw StateError('failed write');
    }
    values[key] = value;
  }
  @override
  Future<T?> getWithFormat<T>(String key, T Function(String) formatter) async =>
      values[key] == null ? null : formatter(values[key]!);
  @override
  Future<void> remove(String key) async { values.remove(key); }
  @override
  Future<void> clear() async { values.clear(); }
}

void main() {
  test('history round trip preserves cursor and skips inaccessible pages', () {
    final saved = TabSession(tabs: [], activeId: 'b', history: ['a','deleted','b','c'],
      historyCursor: 2, closed: ['closed','deleted'],
    );
    final decoded = TabSession.decode(saved.encode())!;
    final history = NavigationHistory();
    final closed = ClosedTabHistory();
    final allowed = {'a','b','c','closed'};
    history.restore(decoded.history, decoded.historyCursor, allowed);
    closed.restore(decoded.closed, allowed);
    expect(history.current, 'b');
    expect(history.target(-1)?.id, 'a');
    expect(history.target(1)?.id, 'c');
    expect(closed.last, 'closed');
    history.dispose();
    closed.dispose();
  });

  test('old session and malformed history remain readable', () {
    final old = TabSession.decode('{"version":1,"tabs":[],"activeId":null}')!;
    expect(old.history, isEmpty);
    expect(old.closed, isEmpty);
    final broken = TabSession.decode('{"version":1,"tabs":[],"history":["a",7,"b"],"historyCursor":2,"closed":["a",4]}')!;
    final history = NavigationHistory();
    history.restore(broken.history, broken.historyCursor, {'a','b'});
    expect(history.current, 'b');
    expect(history.ids, ['a','b']);
    history.dispose();
  });
  test('round trip keeps active tab and stable pinned group', () {
    final snapshot = TabSession(tabs: [
      (id: 'a', pinned: false), (id: 'b', pinned: true),
      (id: 'c', pinned: false), (id: 'b', pinned: false),
    ], activeId: 'c',
    );
    final decoded = TabSession.decode(snapshot.encode())!;
    expect(decoded.tabs.map((tab) => tab.id), ['b', 'a', 'c']);
    expect(decoded.tabs.first.pinned, isTrue);
    expect(decoded.activeId, 'c');
  });

  test('invalid and explicitly empty sessions differ', () {
    expect(TabSession.decode('invalid'), isNull);
    expect(TabSession.decode('{"version":2,"tabs":[]}'), isNull);
    final empty = TabSession.decode(TabSession(tabs: [], activeId: null).encode())!;
    expect(empty.tabs, isEmpty);
    expect(empty.activeId, isNull);
  });

  test('session storage separates accounts and workspaces, preserves latest write', () async {
    final store = TabSessionStore(_Storage());
    final a = TabSession(tabs: [(id: 'a', pinned: true)], activeId: 'a');
    final b = TabSession(tabs: [(id: 'b', pinned: false)], activeId: 'b');
    await Future.wait([
      store.write('user1', 'one', a),
      store.write('user1', 'one', b),
      store.write('user1', 'two', a),
      store.write('user2', 'one', a),
    ]);
    expect((await store.read('user1', 'one'))!.activeId, 'b');
    expect((await store.read('user1', 'two'))!.activeId, 'a');
    expect((await store.read('user2', 'one'))!.activeId, 'a');
    expect(await store.read('user2', 'two'), isNull);
  });

  test('failed write does not poison subsequent saves', () async {
    final storage = _Storage()..failNext = true;
    final store = TabSessionStore(storage);
    final snapshot = TabSession(tabs: [], activeId: null);
    await expectLater(store.write('u', 'w', snapshot), throwsStateError);
    await store.write('u', 'w', snapshot);
    expect(await store.read('u', 'w'), isNotNull);
  });
}
