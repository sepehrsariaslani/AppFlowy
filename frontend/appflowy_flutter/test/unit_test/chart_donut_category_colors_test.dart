import 'package:appflowy/plugins/database/domain/chart_donut_category_colors.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('donut category colors', () {
    test('ignores malformed and automatic overrides', () {
      expect(
        parseDonutCategoryColors({
          'done': 'secondary',
          'active': 'automatic',
          '': 'primary',
          'unknown': 2,
          'invalid': 'not_a_color',
        }),
        {'done': DatabaseChartDonutCategoryColor.secondary},
      );
    });

    test('assigns a role and resets to automatic', () {
      final activeKey =
          donutCategoryColorKey('status-field', 'select-option:active');
      final doneKey =
          donutCategoryColorKey('status-field', 'select-option:done');
      final colored = updateDonutCategoryColor(
        current: const {
          'old-category': DatabaseChartDonutCategoryColor.secondary,
        },
        visibleCategoryKeys: [activeKey, doneKey],
        categoryKey: doneKey,
        color: DatabaseChartDonutCategoryColor.tertiary,
      );

      expect(colored[doneKey], DatabaseChartDonutCategoryColor.tertiary);
      expect(
        colored['old-category'],
        DatabaseChartDonutCategoryColor.secondary,
      );
      final reset = updateDonutCategoryColor(
        current: colored,
        visibleCategoryKeys: [activeKey, doneKey],
        categoryKey: doneKey,
        color: DatabaseChartDonutCategoryColor.automatic,
      );

      expect(reset, {'old-category': DatabaseChartDonutCategoryColor.secondary});
    });

    test('scopes stable identities to their source field', () {
      expect(
        donutCategoryColorKey('date-field', 'day:2026-12-01'),
        isNot(donutCategoryColorKey('date-field', 'day:2026-12-02')),
      );
      expect(
        donutCategoryColorKey('date-field', 'day:2026-12-01'),
        isNot(donutCategoryColorKey('status-field', 'day:2026-12-01')),
      );
    });

    test('keeps metadata bounded by pruning a hidden category', () {
      final current = {
        for (var index = 0; index < maxDonutCategoryColorOverrides; index++)
          'hidden-$index': DatabaseChartDonutCategoryColor.secondary,
      };
      const activeKey = 'active-category';
      final updated = updateDonutCategoryColor(
        current: current,
        visibleCategoryKeys: const [activeKey],
        categoryKey: activeKey,
        color: DatabaseChartDonutCategoryColor.primary,
      );

      expect(updated.length, maxDonutCategoryColorOverrides);
      expect(updated[activeKey], DatabaseChartDonutCategoryColor.primary);
      expect(updated.containsKey('hidden-0'), isFalse);
    });
  });
}
