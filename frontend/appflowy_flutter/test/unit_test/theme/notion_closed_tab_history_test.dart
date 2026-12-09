import 'package:appflowy/workspace/application/tabs/closed_tab_history.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('closed tabs remember last unique page and clear on workspace change', () {
    final history = ClosedTabHistory();
    history.record('a');
    history.record('b');
    history.record('a');
    expect(history.last, 'a');
    history.remove('a');
    expect(history.last, 'b');
    history.clear();
    expect(history.last, isNull);
    history.dispose();
  });
  test('closed history ignores blank and bounds memory', () {
    final history = ClosedTabHistory()..record('');
    expect(history.last, isNull);
    for (var i = 0; i < 50; i++) {
      history.record('$i');
    }
    var count = 0;
    while (history.last != null) {
      history.remove(history.last!);
      count++;
    }
    expect(count, ClosedTabHistory.capacity);
    history.dispose();
  });
}
