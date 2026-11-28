import 'package:appflowy/mobile/presentation/mobile_bottom_navigation_bar.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('navigation destinations match the shell branches; add is an action', () {
    expect(BottomNavigationBarItemType.destinations.map((item) => item.branchIndex), [0, 1, 2, 3, null]);
    expect(BottomNavigationBarItemType.favorites.routeName, '/favorite');
    expect(BottomNavigationBarItemType.add.routeName, isNull);
  });
}
