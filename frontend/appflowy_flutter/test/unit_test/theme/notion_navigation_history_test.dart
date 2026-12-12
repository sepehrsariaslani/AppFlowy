import 'package:appflowy/workspace/application/tabs/navigation_history.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('back and forward retain history without duplicate visits', () {
    final history = NavigationHistory();
    history.record('a');
    history.record('a');
    history.record('b');
    history.record('c');
    expect(history.target(-1)?.id, 'b');
    final revision = history.revision;
    expect(history.accept(history.target(-1)!.index, revision), isTrue);
    expect(history.current, 'b');
    expect(history.target(1)?.id, 'c');
    expect(history.target(-1)?.id, 'a');
    history.dispose();
  });

  test('new navigation truncates forward history; stale result cannot commit', () {
    final history = NavigationHistory()..record('a')..record('b')..record('c');
    final target = history.target(-1)!;
    final revision = history.revision;
    history.accept(target.index, revision);
    history.record('d');
    expect(history.canForward, isFalse);
    expect(history.target(-1)?.id, 'b');
    expect(history.accept(target.index, revision), isFalse);
    history.clear();
    expect(history.current, isNull);
    expect(history.canBack, isFalse);
    history.dispose();
  });

  test('discard unavailable destination keeps current and enables further back', () {
    final history = NavigationHistory()..record('a')..record('missing')..record('c');
    final target = history.target(-1)!;
    final revision = history.revision;
    expect(history.discardTarget(target.index, revision), isTrue);
    expect(history.current, 'c');
    expect(history.target(-1)?.id, 'a');
    expect(history.discardTarget(0, revision), isFalse);
    expect(history.discardTarget(1, history.revision), isFalse);
    history.dispose();
  });

  test('discard forward destination does not shift current page', () {
    final history = NavigationHistory()..record('a')..record('missing')..record('c');
    history.accept(0, history.revision);
    expect(history.discardTarget(1, history.revision), isTrue);
    expect(history.current, 'a');
    expect(history.target(1)?.id, 'c');
    history.dispose();
  });

  test('history is bounded', () {
    final history = NavigationHistory();
    for (var i = 0; i < 110; i++) {
      history.record('$i');
    }
    var count = 0;
    while (history.canBack) {
      history.accept(history.target(-1)!.index, history.revision);
      count++;
    }
    expect(count, NavigationHistory.capacity - 1);
    expect(history.current, '10');
    history.dispose();
  });
}
