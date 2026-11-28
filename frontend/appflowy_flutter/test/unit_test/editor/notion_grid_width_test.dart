import 'package:appflowy/plugins/database/grid/presentation/layout/layout.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('full-width grid fills available viewport without shrinking columns', () {
    expect(GridLayout.viewportWidth(420, 1200, fullWidth: true), 1200);
    expect(GridLayout.viewportWidth(1800, 1200, fullWidth: true), 1800);
    expect(GridLayout.viewportWidth(420, 1200, fullWidth: false), 420);
    expect(GridLayout.viewportWidth(420, double.infinity, fullWidth: true), 420);
  });
}
