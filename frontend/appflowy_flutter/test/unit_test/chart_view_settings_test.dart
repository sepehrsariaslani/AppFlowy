import 'package:appflowy/plugins/database/domain/chart_donut_category_colors.dart';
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

  group('ChartViewSettings donut palette', () {
    test('defaults legacy settings to primary and round trips each accent', () {
      expect(
        ChartViewSettings.fromJson({'chart_type': 'donut'}).donutPalette,
        DatabaseChartDonutPalette.primary,
      );
      for (final palette in DatabaseChartDonutPalette.values) {
        final decoded = ChartViewSettings.fromJson(
          ChartViewSettings(donutPalette: palette).toJson(),
        );
        expect(decoded.donutPalette, palette);
      }
      expect(
        ChartViewSettings.fromJson({'donut_palette': 'unknown'}).donutPalette,
        DatabaseChartDonutPalette.primary,
      );
      final resetToPrimary = ChartViewSettings.fromJson({
        'donut_palette': 'secondary',
      }).copyWith(donutPalette: DatabaseChartDonutPalette.primary);
      expect(resetToPrimary.toJson()['donut_palette'], 'primary');
    });

    test('rotates theme accents as the selected first color', () {
      expect(DatabaseChartDonutPalette.primary.colorOffset, 0);
      expect(DatabaseChartDonutPalette.tertiary.colorOffset, 1);
      expect(DatabaseChartDonutPalette.secondary.colorOffset, 2);
    });
  });

  group('ChartViewSettings donut category order', () {
    test('persists for standalone views and dashboard cards', () {
      const order = ['Active', 'Done', 'Backlog'];
      final settings = ChartViewSettings(
        chartType: DatabaseChartType.donut,
        donutPalette: DatabaseChartDonutPalette.secondary,
        donutCategoryOrder: order,
      );

      expect(
        ChartViewSettings.fromJson(settings.toJson()).donutCategoryOrder,
        order,
      );
      expect(
        ChartViewSettings.fromJson(settings.toJson()).donutPalette,
        DatabaseChartDonutPalette.secondary,
      );

      final card = DashboardCardSettings(
        id: 'card-1',
        title: 'Tasks',
        chart: settings,
      );
      expect(
        DashboardCardSettings.fromJson(card.toJson())!
            .chart.donutCategoryOrder,
        order,
      );
      expect(
        DashboardCardSettings.fromJson(card.toJson())!.chart.donutPalette,
        DatabaseChartDonutPalette.secondary,
      );
    });

    test('drops invalid and duplicate labels when loading metadata', () {
      final settings = ChartViewSettings.fromJson({
        'donut_category_order': ['Done', '', 3, 'Active', 'Done'],
      });

      expect(settings.donutCategoryOrder, ['Done', 'Active']);
    });
  });

  group('ChartViewSettings donut category colors', () {
    test('round trips overrides for views and dashboard cards', () {
      final colors = {
        donutCategoryColorKey('status-field', 'select-option:active'):
            DatabaseChartDonutCategoryColor.primary,
        donutCategoryColorKey('status-field', 'select-option:done'):
            DatabaseChartDonutCategoryColor.tertiary,
      };
      final settings = ChartViewSettings(
        chartType: DatabaseChartType.donut,
        donutCategoryColors: colors,
      );

      expect(
        ChartViewSettings.fromJson(settings.toJson()).donutCategoryColors,
        colors,
      );
      final card = DashboardCardSettings(
        id: 'card-colors',
        title: 'Status',
        chart: settings,
      );
      expect(
        DashboardCardSettings.fromJson(card.toJson())!
            .chart.donutCategoryColors,
        colors,
      );
    });

    test('omits empty overrides and decodes them as cleared', () {
      final cleared = ChartViewSettings(
        donutCategoryColors: {
          donutCategoryColorKey('status-field', 'select-option:done'):
              DatabaseChartDonutCategoryColor.secondary,
        },
      ).copyWith(donutCategoryColors: const {});

      expect(cleared.toJson().containsKey('donut_category_colors'), isFalse);
      expect(ChartViewSettings.fromJson(cleared.toJson()).donutCategoryColors, isEmpty);
    });
  });
}
