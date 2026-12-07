import 'package:appflowy/plugins/document/presentation/editor_plugins/columns/column_resize_logic.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('normalizes missing and invalid legacy ratios', () {
    final ratios = normalizedColumnRatios([null, 'bad', double.nan, -1]);
    expect(ratios, [.25, .25, .25, .25]);
    expect(normalizedColumnRatios([.2, .4]).reduce((a,b) => a+b),
      closeTo(1, 1e-10),);
  });

  test('a resize changes only two adjacent columns and conserves width', () {
    final next = resizeColumnPair([.2, .3, .5], 0, 60, 600);
    expect(next[0], closeTo(.3, 1e-10));
    expect(next[1], closeTo(.2, 1e-10));
    expect(next[2], .5);
    expect(next.reduce((a,b) => a+b), closeTo(1, 1e-10));
  });

  test('resizing clamps rather than losing a column', () {
    final next = resizeColumnPair([.5, .5], 0, 1000, 600);
    expect(next[0], closeTo(.9, 1e-10));
    expect(next[1], closeTo(.1, 1e-10));
  });

  test('invalid geometry is ignored and narrow pairs stay valid', () {
    expect(resizeColumnPair([.5,.5], 0, 20, 0), [.5,.5]);
    expect(resizeColumnPair([.5,.5], 1, 20, 500), [.5,.5]);
    final next = resizeColumnPair([.04,.06,.9], 0, -50, 300);
    expect(next[0], closeTo(.05, 1e-10));
    expect(next[1], closeTo(.05, 1e-10));
  });
}
