import 'package:appflowy/workspace/application/command_palette/palette_command.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('matches Persian labels and English aliases with stable rank', () {
    expect(PaletteCommandSearch.rank('تغییر نام صفحه', ['rename page'], 'تغيير نام'), 1);
    expect(PaletteCommandSearch.rank('تغییر نام صفحه', ['rename page'], 'rename page'), 0);
    expect(PaletteCommandSearch.rank('تغییر نام صفحه', ['rename page'], 'page'), 2);
    expect(PaletteCommandSearch.rank('تغییر نام صفحه', ['rename page'], 'trash'), isNull);
    expect(PaletteCommandSearch.rank('تغییر نام صفحه', [], ''), 0);
  });

  test('navigation skips disabled commands and clamps boundaries', () {
    expect(PaletteCommandSearch.move([0, 3, 5], 0, 1), 3);
    expect(PaletteCommandSearch.move([0, 3, 5], 3, 1), 5);
    expect(PaletteCommandSearch.move([0, 3, 5], 5, 1), 5);
    expect(PaletteCommandSearch.move([0, 3, 5], 0, -1), 0);
    expect(PaletteCommandSearch.move([], null, 1), isNull);
    expect(PaletteCommandSearch.move([3, 5], null, 1), 3);
  });
}
