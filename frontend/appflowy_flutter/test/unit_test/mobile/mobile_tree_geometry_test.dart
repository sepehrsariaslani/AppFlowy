import 'package:appflowy/mobile/presentation/page_item/mobile_tree_geometry.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('tree filters empty, duplicate, self and ancestor identifiers', () {
    expect(visibleTreeChildren(['parent', '', 'a', 'a', 'b', 'root'], (id) => id, {'root','parent'}), ['a','b']);
  });
  test('deep pages stay inside available space', () {
    expect(mobileTreeIndent(25, 16, 320), 96);
    expect(mobileTreeIndent(4, 16, 210), 30);
    expect(mobileTreeIndent(0, 16, 320), 0);
  });
  test('narrow screen has no negative indentation', () {
    expect(mobileTreeIndent(3, 16, 150), 0);
  });
}
