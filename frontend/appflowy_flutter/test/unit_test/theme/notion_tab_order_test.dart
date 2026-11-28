import 'package:appflowy/workspace/application/tabs/tab_order.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('closing tab before current keeps selected identity', () {
    expect(TabOrder.indexAfterClose(2, 0, 3), 1);
    expect(TabOrder.indexAfterClose(2, 2, 2), 1);
    expect(TabOrder.indexAfterClose(0, 1, 2), 0);
  });
  test('reorder protects the pinned group and original list', () {
    final tabs = ['p1','p2','a','b','c'];
    bool pinned(String id) => id.startsWith('p');
    expect(TabOrder.reorder(tabs, 0, 5, pinned), ['p2','p1','a','b','c']);
    expect(TabOrder.reorder(tabs, 4, 0, pinned), ['p1','p2','c','a','b']);
    expect(TabOrder.reorder(tabs, 2, 5, pinned), ['p1','p2','b','c','a']);
    expect(tabs, ['p1','p2','a','b','c']);
    expect(TabOrder.reorder(tabs, -1, 0, pinned), isNull);
  });
}
