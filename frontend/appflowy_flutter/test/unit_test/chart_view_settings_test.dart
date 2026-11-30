import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('ChartViewSettings donut hole size', () {
    test('legacy chart metadata defaults to the current medium hole', () {
      final settings = ChartViewSettings.fromJson({
        'chart_type': 'donut',
      });

      expect(settings.donutHoleSize, DatabaseChartDonutHoleSize.medium);
      expect(settings.donutHoleSize.holeRatio, 2 / 3);
    });

    test('round trips each persisted size and defaults invalid values', () {
      for (final size in DatabaseChartDonutHoleSize.values) {
        final decoded = ChartViewSettings.fromJson(
          ChartViewSettings(donutHoleSize: size).toJson(),
        );
        expect(decoded.donutHoleSize, size);
      }

      expect(
        ChartViewSettings.fromJson({'donut_hole_size': 'unknown'}).donutHoleSize,
        DatabaseChartDonutHoleSize.medium,
      );
    });
  });
}
