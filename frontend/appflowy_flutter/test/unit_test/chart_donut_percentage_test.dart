import 'package:appflowy/plugins/database/domain/chart_donut_percentage.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('chart donut percentages', () {
    test('uses the values represented by the displayed segments', () {
      final total = chartDonutTotal([25, 75, null, -10]);

      expect(total, 100);
      expect(chartDonutShare(25, total), .25);
      expect(chartDonutShare(75, total), .75);
      expect(chartDonutShare(0, total), 0);
    });

    test('does not produce a share for missing or incompatible values', () {
      expect(chartDonutShare(null, 10), isNull);
      expect(chartDonutShare(-2, 10), isNull);
      expect(chartDonutShare(double.infinity, 10), isNull);
      expect(chartDonutShare(2, 0), isNull);
      expect(chartDonutShare(2, double.infinity), isNull);
    });
  });
}
