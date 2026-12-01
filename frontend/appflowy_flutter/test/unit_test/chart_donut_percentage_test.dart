import 'dart:math' as math;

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

    test('only paints labels when the segment and ring can fit the text', () {
      expect(
        chartDonutLabelFits(
          sweepRadians: math.pi / 2,
          radius: 100,
          ringThickness: 20,
          labelWidth: 30,
          labelHeight: 12,
        ),
        isTrue,
      );
      expect(
        chartDonutLabelFits(
          sweepRadians: .2,
          radius: 100,
          ringThickness: 20,
          labelWidth: 30,
          labelHeight: 12,
        ),
        isFalse,
      );
      expect(
        chartDonutLabelFits(
          sweepRadians: math.pi / 2,
          radius: 100,
          ringThickness: 15,
          labelWidth: 30,
          labelHeight: 12,
        ),
        isFalse,
      );
    });

    test('shrinks labels to fit narrower segments without dropping below 8px', () {
      expect(
        chartDonutLabelFontSize(
          sweepRadians: .5,
          radius: 100,
          ringThickness: 20,
          labelWidthAtMaxFontSize: 22,
          labelHeightAtMaxFontSize: 12,
        ),
        10,
      );
      expect(
        chartDonutLabelFontSize(
          sweepRadians: .29,
          radius: 100,
          ringThickness: 20,
          labelWidthAtMaxFontSize: 22,
          labelHeightAtMaxFontSize: 12,
        ),
        9.5,
      );
      expect(
        chartDonutLabelFontSize(
          sweepRadians: .2,
          radius: 100,
          ringThickness: 20,
          labelWidthAtMaxFontSize: 22,
          labelHeightAtMaxFontSize: 12,
        ),
        isNull,
      );
    });
  });
}
